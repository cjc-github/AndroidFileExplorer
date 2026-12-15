import { describe, expect, it } from "vitest";

import { distributeColumnWidths } from "./tableWidths";

describe("distributeColumnWidths", () => {
  it("keeps minimum widths when the container is too narrow", () => {
    expect(distributeColumnWidths([100, 50, 80], 180)).toEqual([100, 50, 80]);
  });

  it("shares extra width equally and keeps the exact total", () => {
    const widths = distributeColumnWidths([100, 50, 80], 260);
    expect(widths).toEqual([110, 60, 90]);
    expect(widths.reduce((sum, width) => sum + width, 0)).toBe(260);
  });

  it("puts the rounding remainder into the first column", () => {
    const widths = distributeColumnWidths([100, 100, 100], 401);
    expect(widths).toEqual([135, 133, 133]);
    expect(widths.reduce((sum, width) => sum + width, 0)).toBe(401);
  });
});
