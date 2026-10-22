import { describe, expect, it } from "vitest";
import { validatePatchConfig } from "../../src/applier/patch-validator.ts";

const persistedSample = {
    categories: { updates: "C1" },
    channels: { news: "CH1", rules: "CH2" },
    roles: { admin: "R1", verified: "R2" },
    webhooks: { gh: "WH1" },
};

describe("validatePatchConfig", () => {
    it("accepts patch with all refs resolved against persisted", () => {
        const config = {
            categories: [{ name: "📢Updates", ref: "updates" }],
            mode: "patch",
            roles: [{ name: "Admin", ref: "admin" }],
            rootChannels: [{ name: "📜rules-gate", ref: "rules" }],
        };
        const result = validatePatchConfig(config, persistedSample);
        expect(result.valid).toBe(true);
        expect(result.errors).toHaveLength(0);
    });

    it("rejects role ref not in persisted (no _new marker)", () => {
        const config = { mode: "patch", roles: [{ name: "NewRole", ref: "newrole" }] };
        const result = validatePatchConfig(config, persistedSample);
        expect(result.valid).toBe(false);
        expect(result.errors[0]).toContain("newrole");
    });

    it("accepts new ref with _new: true marker", () => {
        const config = { mode: "patch", roles: [{ _new: true, name: "NewRole", ref: "newrole" }] };
        const result = validatePatchConfig(config, persistedSample);
        expect(result.valid).toBe(true);
    });

    it("rejects _new ref that already exists in persisted", () => {
        const config = { mode: "patch", roles: [{ _new: true, name: "Admin", ref: "admin" }] };
        const result = validatePatchConfig(config, persistedSample);
        expect(result.valid).toBe(false);
        expect(result.errors[0]).toContain("already exists");
    });

    it("rejects permissions channel ref not in persisted", () => {
        const config = { mode: "patch", permissions: [{ allow: "ViewChannel", channel: "ghost", role: "admin" }] };
        const result = validatePatchConfig(config, persistedSample);
        expect(result.valid).toBe(false);
        expect(result.errors[0]).toContain("permissions.channel ghost");
    });

    it("rejects permissions role ref not in persisted", () => {
        const config = { mode: "patch", permissions: [{ allow: "ViewChannel", channel: "news", role: "ghost" }] };
        const result = validatePatchConfig(config, persistedSample);
        expect(result.valid).toBe(false);
        expect(result.errors[0]).toContain("permissions.role ghost");
    });

    it("accepts @everyone in permissions role", () => {
        const config = { mode: "patch", permissions: [{ allow: "ViewChannel", channel: "news", role: "@everyone" }] };
        const result = validatePatchConfig(config, persistedSample);
        expect(result.valid).toBe(true);
    });

    it("rejects messages channel ref not in persisted", () => {
        const config = { messages: [{ channel: "ghost", content: "hi", idempotencyKey: "k1" }], mode: "patch" };
        const result = validatePatchConfig(config, persistedSample);
        expect(result.valid).toBe(false);
        expect(result.errors[0]).toContain("messages.channel ghost");
    });

    it("permissions can reference category refs as channel", () => {
        const config = { mode: "patch", permissions: [{ allow: "ViewChannel", channel: "updates", role: "admin" }] };
        const result = validatePatchConfig(config, persistedSample);
        expect(result.valid).toBe(true);
    });

    it("with null persisted (no sidecar), every non-_new ref is unresolved", () => {
        const config = { mode: "patch", roles: [{ name: "Admin", ref: "admin" }] };
        const result = validatePatchConfig(config, null);
        expect(result.valid).toBe(false);
    });
});
