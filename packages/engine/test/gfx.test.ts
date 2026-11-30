import { describe, expect, it } from "vitest";
import { gfxParts, isValidGfx, randomizeGfx } from "../src";

describe("gfx", () => {
  it("allows -1 only in the colour fields", () => {
    const ok = "0;0;0;0;0;0;0;0;0;0;0;-1;-1;-1;-1;-1";
    expect(isValidGfx(ok)).toBe(true);
    expect(gfxParts(ok).slice(11)).toEqual([-1, -1, -1, -1, -1]);
    expect(isValidGfx("0;0;-1;0;0;0;0;0;0;0;0;0;0;0;0;0")).toBe(false);
    expect(gfxParts("0;0;-1")[2]).toBe(0);
  });

  it("randomize keeps Body, Armor and locked fields", () => {
    const gfx = "1;1;5;5;5;1;1;5;9;9;9;-1;5;5;5;5";
    const out = gfxParts(randomizeGfx(gfx, new Set([3, 11]), () => 0));
    expect(out).toEqual([1, 1, 0, 5, 0, 0, 0, 0, 9, 9, 9, -1, 0, 0, 0, 0]);
  });
});
