import { describe, expect, it } from "vitest";
import { validatePatchConfig } from "../../src/applier/patch-validator.ts";

const persistedSample = {
    roles: { admin: "R1", verified: "R2" },
    categories: { updates: "C1" },
    channels: { news: "CH1", rules: "CH2" },
    webhooks: { gh: "WH1" },
};

describe("validatePatchConfig", () => {
    it("accepts patch with all refs resolved against persisted", () => {
        const config = {
            mode: "patch",
            roles: [{ ref: "admin", name: "Admin" }],
            categories: [{ ref: "updates", name: "📢Updates" }],
            rootChannels: [{ ref: "rules", name: "📜rules-gate" }],
        };
        const result = validatePatchConfig(config, persistedSample);
        expect(result.valid).toBe(true);
        expect(result.errors).toHaveLength(0);
    });

    it("rejects role ref not in persisted (no _new marker)", () => {
        const config = { mode: "patch", roles: [{ ref: "newrole", name: "NewRole" }] };
        const result = validatePatchConfig(config, persistedSample);
        expect(result.valid).toBe(false);
        expect(result.errors[0]).toContain("newrole");
    });

    it("accepts new ref with _new: true marker", () => {
        const config = { mode: "patch", roles: [{ ref: "newrole", name: "NewRole", _new: true }] };
        const result = validatePatchConfig(config, persistedSample);
        expect(result.valid).toBe(true);
    });

    it("rejects _new ref that already exists in persisted", () => {
        const config = { mode: "patch", roles: [{ ref: "admin", name: "Admin", _new: true }] };
        const result = validatePatchConfig(config, persistedSample);
        expect(result.valid).toBe(false);
        expect(result.errors[0]).toContain("already exists");
    });

    it("rejects permissions channel ref not in persisted", () => {
        const config = {
            mode: "patch",
            permissions: [{ channel: "ghost", role: "admin", allow: "ViewChannel" }],
        };
        const result = validatePatchConfig(config, persistedSample);
        expect(result.valid).toBe(false);
        expect(result.errors[0]).toContain("permissions.channel ghost");
    });

    it("rejects permissions role ref not in persisted", () => {
        const config = {
            mode: "patch",
            permissions: [{ channel: "news", role: "ghost", allow: "ViewChannel" }],
        };
        const result = validatePatchConfig(config, persistedSample);
        expect(result.valid).toBe(false);
        expect(result.errors[0]).toContain("permissions.role ghost");
    });

    it("accepts @everyone in permissions role", () => {
        const config = {
            mode: "patch",
            permissions: [{ channel: "news", role: "@everyone", allow: "ViewChannel" }],
        };
        const result = validatePatchConfig(config, persistedSample);
        expect(result.valid).toBe(true);
    });

    it("rejects messages channel ref not in persisted", () => {
        const config = {
            mode: "patch",
            messages: [{ channel: "ghost", idempotencyKey: "k1", content: "hi" }],
        };
        const result = validatePatchConfig(config, persistedSample);
        expect(result.valid).toBe(false);
        expect(result.errors[0]).toContain("messages.channel ghost");
    });

    it("permissions can reference category refs as channel", () => {
        const config = {
            mode: "patch",
            permissions: [{ channel: "updates", role: "admin", allow: "ViewChannel" }],
        };
        const result = validatePatchConfig(config, persistedSample);
        expect(result.valid).toBe(true);
    });

    it("with null persisted (no sidecar), every non-_new ref is unresolved", () => {
        const config = { mode: "patch", roles: [{ ref: "admin", name: "Admin" }] };
        const result = validatePatchConfig(config, null);
        expect(result.valid).toBe(false);
    });
});
