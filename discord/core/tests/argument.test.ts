import { describe, expect, it } from "vitest";
import { parseArgs, requireDeclared, typedFlags } from "../grammars/argument.grammar.ts";

const DECLARED = [
    { name: "name", type: "string", description: "a text" },
    { name: "limit", type: "number", description: "a count" },
    { name: "apply", type: "boolean", description: "a switch" },
] as const;

describe("parseArgs", () => {
    it("reads a bare flag as true and a valued flag as text", () => {
        const parsed = parseArgs(["guild:info", "--apply", "--name", "x", "rest"]);
        expect(parsed.positional).toEqual(["guild:info", "rest"]);
        expect(parsed.flags.get("apply")).toBe(true);
        expect(parsed.flags.get("name")).toBe("x");
    });
});

describe("requireDeclared", () => {
    it("names each flag no declaration holds", () => {
        const { flags } = parseArgs(["channel:clean", "--name", "x", "--limt", "5", "--aply"]);
        expect(() => requireDeclared(DECLARED, flags)).toThrow("no such flag: --limt, --aply");
    });

    it("passes declared flags and an empty call", () => {
        const { flags } = parseArgs(["channel:clean", "--name", "x", "--limit", "5", "--apply"]);
        expect(() => requireDeclared(DECLARED, flags)).not.toThrow();
        expect(() => requireDeclared(DECLARED, new Map())).not.toThrow();
    });
});

describe("typedFlags refusals", () => {
    it("refuses a bare string flag", () => {
        expect(() => typedFlags(DECLARED, new Map([["name", true]]))).toThrow("--name takes a value");
    });

    it("refuses an unparsable number", () => {
        expect(() => typedFlags(DECLARED, new Map([["limit", "ten"]]))).toThrow("--limit takes a number");
    });

    it("refuses a bare number flag", () => {
        expect(() => typedFlags(DECLARED, new Map([["limit", true]]))).toThrow("--limit takes a number");
    });
});

describe("typedFlags conversions", () => {
    it("reads a bare boolean as true", () => {
        expect(typedFlags(DECLARED, new Map([["apply", true]])).apply).toBe(true);
    });

    it("reads the text false as false", () => {
        expect(typedFlags(DECLARED, new Map([["apply", "false"]])).apply).toBe(false);
    });

    it("reads a numeric text as its number", () => {
        const limit = 42;
        expect(typedFlags(DECLARED, new Map([["limit", String(limit)]])).limit).toBe(limit);
    });

    it("keeps a string value and drops undeclared flags", () => {
        const raw = new Map<string, string | true>([
            ["name", "x"],
            ["other", "y"],
        ]);
        expect(typedFlags(DECLARED, raw)).toEqual({ name: "x" });
    });
});
