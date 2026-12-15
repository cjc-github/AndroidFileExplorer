import { describe, expect, it } from "vitest";

import { parseDeviceAddress } from "./address";

describe("parseDeviceAddress", () => {
  it("keeps a plain host and the fallback port", () => {
    expect(parseDeviceAddress("192.168.1.50", 5555)).toEqual({
      ip: "192.168.1.50",
      port: 5555,
    });
  });

  it("accepts combined host:port with ASCII or full-width colon", () => {
    expect(parseDeviceAddress("127.0.0.1:5557", 5555)).toEqual({
      ip: "127.0.0.1",
      port: 5557,
    });
    expect(parseDeviceAddress("127.0.0.1：5558", 5555)).toEqual({
      ip: "127.0.0.1",
      port: 5558,
    });
  });

  it("keeps bare IPv6 intact and parses bracketed IPv6:port", () => {
    expect(parseDeviceAddress("::1", 5555)).toEqual({ ip: "::1", port: 5555 });
    expect(parseDeviceAddress("[fe80::1]:5560", 5555)).toEqual({
      ip: "fe80::1",
      port: 5560,
    });
  });

  it("falls back when the embedded port is invalid", () => {
    expect(parseDeviceAddress("127.0.0.1:99999", 5555)).toEqual({
      ip: "127.0.0.1:99999",
      port: 5555,
    });
  });
});
