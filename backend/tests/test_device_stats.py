"""``GET /api/v1/devices/stats``：KPI 卡片用的设备状态计数。

两条要求锁在这里：

1. 计数来自数据库，按状态分组，数量要准；
2. 统计接口**不触发 adb 探测**——「设备资源」页会跟着列表高频刷新 KPI，探测
   成本不能落在统计接口上（否则每 3 秒把所有设备 shell 一遍）。
"""

from __future__ import annotations

import asyncio

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlmodel import SQLModel

from app.config import settings
from app.db import session as db_session
from app.main import app
from app.models.device import DeviceRecord
from app.state import get_transport_resolver
from app.transports.base import DeviceEntry

from .conftest import FakeTransport


def run_sync(coro):
    return asyncio.run(coro)


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{tmp_path / 'stats.db'}")
    monkeypatch.setattr(settings, "download_dir", tmp_path / "downloads")
    monkeypatch.setattr(settings, "upload_dir", tmp_path / "uploads")

    transport = FakeTransport(
        endpoint="local:127.0.0.1:5037",
        devices=[DeviceEntry(serial="emulator-5554", state="device", model="Pixel_5")],
    )
    resolver = get_transport_resolver()
    original_local = resolver._local
    resolver._local = transport  # type: ignore[assignment]

    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'stats.db'}")
    maker = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    db_session.engine = engine
    db_session.async_session_maker = maker

    async def _prepare() -> None:
        async with engine.begin() as connection:
            await connection.run_sync(SQLModel.metadata.create_all)

    run_sync(_prepare())

    with TestClient(app) as test_client:
        test_client.transport = transport  # type: ignore[attr-defined]
        yield test_client

    resolver._local = original_local
    run_sync(engine.dispose())


def _seed(rows: list[tuple[str, str, bool, int | None]]) -> None:
    """rows: (uid, status, is_rooted, engine_id)"""

    async def _run() -> None:
        async with db_session.async_session_maker() as session:
            for uid, status, rooted, engine_id in rows:
                session.add(
                    DeviceRecord(
                        uid=uid,
                        serial=uid,
                        status=status,
                        is_rooted=rooted,
                        engine_id=engine_id,
                    )
                )
            await session.commit()

    run_sync(_run())


def test_stats_counts_every_state(client):
    _seed(
        [
            ("d1", "online", True, None),
            ("d2", "online", False, None),
            ("d3", "offline", False, None),
            ("d4", "unauthorized", False, None),
            ("d5", "error", False, None),
            ("d6", "permission_denied", False, None),
        ]
    )

    response = client.get("/api/v1/devices/stats")

    assert response.status_code == 200
    data = response.json()["data"]
    assert data == {
        "total": 6,
        "online": 2,
        "offline": 1,
        "unauthorized": 1,
        "permission_denied": 1,
        "error": 1,
        "rooted": 1,
    }


def test_stats_does_not_touch_adb(client):
    calls: list[str] = []

    async def counting_list_devices() -> list[DeviceEntry]:
        calls.append("list_devices")
        return []

    client.transport.list_devices = counting_list_devices  # type: ignore[method-assign]

    response = client.get("/api/v1/devices/stats")

    assert response.status_code == 200
    assert calls == []
    assert response.json()["data"]["total"] == 0


def test_stats_can_be_scoped_to_one_machine(client):
    _seed(
        [
            ("local-1", "online", False, None),
            ("remote-1", "offline", False, 7),
            ("remote-2", "online", True, 7),
        ]
    )

    scoped = client.get("/api/v1/devices/stats", params={"engine_id": 7}).json()["data"]
    assert scoped["total"] == 2
    assert scoped["online"] == 1
    assert scoped["offline"] == 1
    assert scoped["rooted"] == 1

    everything = client.get("/api/v1/devices/stats").json()["data"]
    assert everything["total"] == 3
