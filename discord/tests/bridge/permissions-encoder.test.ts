import { decodePermissions, encodePermissions, listPermissionNames } from "../../src/bridge/permissions-encoder.ts";
import { describe, expect, it } from "vitest";

describe("permissions-encoder", () => {
    it("encodes empty input as 0n", () => {
        expect(encodePermissions(null)).toBe(0n);
        expect(encodePermissions(undefined)).toBe(0n);
        expect(encodePermissions("")).toBe(0n);
    });

    it("passes BigInt input through unchanged", () => {
        expect(encodePermissions(1024n)).toBe(1024n);
    });

    it("encodes a single permission name to its bitfield", () => {
        const bits = encodePermissions("ViewChannel");
        expect(bits).toBe(1024n);
    });

    it("encodes a comma-separated list of permission names", () => {
        const bits = encodePermissions("ViewChannel,SendMessages");
        expect(bits).toBe(1024n | 2048n);
    });

    it("encodes a numeric string as BigInt", () => {
        expect(encodePermissions("8")).toBe(8n);
    });

    it("throws on unknown permission names", () => {
        expect(() => encodePermissions("NonExistentPerm")).toThrow("unknown permission");
    });

    it("decodes a bitfield into an array of permission names", () => {
        const names = decodePermissions(1024n | 2048n);
        expect(names).toContain("ViewChannel");
        expect(names).toContain("SendMessages");
    });

    it("round-trips encode → decode → encode", () => {
        const bits = encodePermissions("ViewChannel,EmbedLinks,AttachFiles");
        const names = decodePermissions(bits);
        const reencoded = encodePermissions(names);
        expect(reencoded).toBe(bits);
    });

    it("lists all valid permission names", () => {
        const names = listPermissionNames();
        expect(names.length).toBeGreaterThan(20);
        expect(names).toContain("ViewChannel");
        expect(names).toContain("Administrator");
    });
});
