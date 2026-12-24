import { decodePermissions, encodePermissions, listPermissionNames } from "../converters/permission.converter.ts";
import { describe, expect, it } from "vitest";

const NONE = BigInt(0);
const ADMINISTRATOR = BigInt("0x0000000000000008");
const VIEW_CHANNEL = BigInt("0x0000000000000400");
const SEND_MESSAGES = BigInt("0x0000000000000800");
const LEAST_FLAG_COUNT = 20;

describe("permission encoding", () => {
    it("encodes empty input as 0n", () => {
        expect(encodePermissions(null)).toBe(NONE);
        expect(encodePermissions(undefined)).toBe(NONE);
        expect(encodePermissions("")).toBe(NONE);
    });

    it("passes BigInt input through unchanged", () => {
        expect(encodePermissions(VIEW_CHANNEL)).toBe(VIEW_CHANNEL);
    });

    it("encodes a single permission name to its bitfield", () => {
        expect(encodePermissions("ViewChannel")).toBe(VIEW_CHANNEL);
    });

    it("encodes a comma-separated list of permission names", () => {
        expect(encodePermissions("ViewChannel,SendMessages")).toBe(VIEW_CHANNEL | SEND_MESSAGES);
    });

    it("encodes a numeric string as BigInt", () => {
        expect(encodePermissions(String(ADMINISTRATOR))).toBe(ADMINISTRATOR);
    });

    it("throws on unknown permission names", () => {
        expect(() => encodePermissions("NonExistentPerm")).toThrow("unknown permission");
    });
});

describe("permission decoding", () => {
    it("decodes a bitfield into an array of permission names", () => {
        const names = decodePermissions(VIEW_CHANNEL | SEND_MESSAGES);
        expect(names).toContain("ViewChannel");
        expect(names).toContain("SendMessages");
    });

    it("round-trips encode → decode → encode", () => {
        const bits = encodePermissions("ViewChannel,EmbedLinks,AttachFiles");
        expect(encodePermissions(decodePermissions(bits))).toBe(bits);
    });

    it("lists all valid permission names", () => {
        const names = listPermissionNames();
        expect(names.length).toBeGreaterThan(LEAST_FLAG_COUNT);
        expect(names).toContain("ViewChannel");
        expect(names).toContain("Administrator");
    });
});
