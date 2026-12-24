import { describe, expect, it } from "vitest";
import { isHexColor } from "../predicates/colour.predicate.ts";

describe("isHexColor", () => {
    it("accepts 6-digit hex with # prefix", () => {
        expect(isHexColor("#ff0000")).toBe(true);
        expect(isHexColor("#5865F2")).toBe(true);
        expect(isHexColor("#00FFAB")).toBe(true);
    });

    it("rejects missing # prefix", () => {
        expect(isHexColor("ff0000")).toBe(false);
    });

    it("rejects wrong length", () => {
        expect(isHexColor("#fff")).toBe(false);
        expect(isHexColor("#ff00000")).toBe(false);
    });

    it("rejects non-hex chars", () => {
        expect(isHexColor("#zz0000")).toBe(false);
        expect(isHexColor("#ff!000")).toBe(false);
    });
});
