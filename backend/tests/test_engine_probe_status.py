"""回归：agent（MDD）通道探测失败时，机器不能被标成「已连接」。

这里锁住两个真实缺陷：

1. ``RemoteEngineTransport.list_devices`` 曾经把连接失败吞成空列表返回，
   上层以为「机器通了，只是没设备」，于是把机器标成 ``connected``；
2. ``create_engine`` 只在**探测成功**后才 ``resolver.register_engine(...)``，
   探测失败的机器没进 resolver 映射表，之后 ``for_engine(engine_id)`` 会
   回落到**本机**传输——本机通了，这台打不通的机器就被标成「已连接」。

另外两个传输层（local_adb / ssh_adb）一直都是抛异常的，三者行为必须一致。
"""

from __future__ import annotations

import asyncio
import socket

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlmodel import SQLModel

from app.db import session as db_session
from app.main import app
from app.state import get_transport_resolver
from app.transports.base import TransportError
from app.transports.remote_engine import RemoteEngineTransport

from .conftest import FakeTransport


def run_sync(coro):
    return asyncio.run(coro)


@pytest.fixture
def closed_port():
    """A port nobody listens on: connecting to it fails immediately."""
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    return port


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{tmp_path / 'test.db'}")

    transport = FakeTransport(endpoint="local:127.0.0.1:5037", devices=[], tree={})

    resolver = get_transport_resolver()
    original_local = resolver._local
    original_override = resolver._remote_override
    resolver._local = transport  # type: ignore[assignment]
    # Remote engines must resolve to a fake transport as well, otherwise the
    # test would probe a real machine on the network.
    resolver._remote_override = lambda _host, _port: transport

    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'test.db'}")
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
    resolver._remote_override = original_override
    run_sync(engine.dispose())


# ---------------------------------------------------------------- transport


@pytest.mark.asyncio
async def test_agent_transport_raises_when_the_machine_is_unreachable(closed_port):
    """连不上的 agent 通道必须抛异常，不能假装「0 台设备」。"""
    transport = RemoteEngineTransport(
        "127.0.0.1", closed_port, connect_timeout=1.0, command_timeout=1.0
    )
    try:
        with pytest.raises(TransportError):
            await transport.list_devices()
    finally:
        await transport.close()


# ------------------------------------------------------------------- api


def _engine_row(client, engine_id: int) -> dict:
    rows = client.get("/api/v1/engines").json()["data"]
    return next(row for row in rows if row["id"] == engine_id)


def test_a_machine_whose_first_probe_fails_is_not_connected(client, closed_port):
    """首次探测失败 → 状态是 error，响应里说明探测失败。"""
    resolver = get_transport_resolver()
    # This machine is the unreachable one: use the real agent transport so
    # the failure path is the production one.
    resolver._remote_override = lambda _host, _port: RemoteEngineTransport(
        "127.0.0.1", closed_port, connect_timeout=1.0, command_timeout=1.0
    )

    created = client.post(
        "/api/v1/engines",
        json={
            "name": "打不通的 agent",
            "host": "127.0.0.1",
            "port": closed_port,
            "kind": "remote",
        },
    )
    assert created.status_code == 200
    engine_id = created.json()["data"]["id"]

    assert _engine_row(client, engine_id)["status"] != "connected"
    assert "探测失败" in created.json()["message"]


def test_refresh_keeps_an_unreachable_machine_in_error(client, closed_port):
    """刷新时连不上的机器必须还是 error，不能因为回落到本机而变成 connected。"""
    resolver = get_transport_resolver()
    resolver._remote_override = lambda _host, _port: RemoteEngineTransport(
        "127.0.0.1", closed_port, connect_timeout=1.0, command_timeout=1.0
    )

    created = client.post(
        "/api/v1/engines",
        json={
            "name": "打不通的 agent",
            "host": "127.0.0.1",
            "port": closed_port,
            "kind": "remote",
        },
    )
    engine_id = created.json()["data"]["id"]

    response = client.get("/api/v1/devices", params={"refresh": "true"})
    assert response.status_code == 200

    # 关键断言：连不上的机器不能显示为「已连接」。
    assert _engine_row(client, engine_id)["status"] == "error"


def test_a_failing_machine_keeps_its_error_reason(client, closed_port):
    """失败原因要留下来，前端才能显示「为什么不通」。"""
    resolver = get_transport_resolver()
    resolver._remote_override = lambda _host, _port: RemoteEngineTransport(
        "127.0.0.1", closed_port, connect_timeout=1.0, command_timeout=1.0
    )

    created = client.post(
        "/api/v1/engines",
        json={
            "name": "打不通的 agent",
            "host": "127.0.0.1",
            "port": closed_port,
            "kind": "remote",
        },
    )
    engine_id = created.json()["data"]["id"]
    client.get("/api/v1/devices", params={"refresh": "true"})

    row = _engine_row(client, engine_id)
    assert row["last_error"]
    assert row["status"] == "error"
