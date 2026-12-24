import { describe, expect, it } from "vitest";
import { isDigitsOnly, isSnowflake } from "../predicates/snowflake.predicate.ts";

describe("isSnowflake", () => {
    it("accepts 17-20 digit strings", () => {
        expect(isSnowflake("12345678901234567")).toBe(true);
        expect(isSnowflake("12345678901234567890")).toBe(true);
    });

    it("rejects strings outside 17-20 length", () => {
        expect(isSnowflake("1234567890123456")).toBe(false);
        expect(isSnowflake("123456789012345678901")).toBe(false);
    });

    it("rejects strings with non-digits", () => {
        expect(isSnowflake("12345678901234567a")).toBe(false);
        expect(isSnowflake("@everyone")).toBe(false);
    });

    it("rejects empty and non-string input", () => {
        expect(isSnowflake("")).toBe(false);
        expect(isSnowflake(null)).toBe(false);
    });
});

describe("isDigitsOnly", () => {
    it("accepts pure digit strings", () => {
        expect(isDigitsOnly("123")).toBe(true);
        expect(isDigitsOnly("0")).toBe(true);
    });

    it("rejects empty string", () => {
        expect(isDigitsOnly("")).toBe(false);
    });

    it("rejects strings with non-digits", () => {
        expect(isDigitsOnly("12a")).toBe(false);
        expect(isDigitsOnly("-1")).toBe(false);
    });
});
