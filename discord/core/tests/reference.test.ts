import { describe, expect, it } from "vitest";
import { buildRefMap } from "../builders/reference.builder.ts";
import { validatePatchConfig } from "../validators/reference.validator.ts";
import { pruneRefs } from "../rules/reference.rule.ts";

const RELEASE_NOTES = "🚀release-notes";

const STALE_REFS = {
    categories: { meta: "333" },
    channels: { general: "444" },
    roles: { admin: "111", gone: "999" },
    webhooks: { gh: "555" },
};

const LIVE_IDS = {
    categories: [{ id: "333" }],
    channels: [{ id: "444" }],
    roles: [{ id: "111" }],
    webhooks: [{ id: "555" }],
};

describe("pruneRefs", () => {
    it("drops ref→id pairs whose id no longer exists live", () => {
        const pruned = pruneRefs(STALE_REFS, LIVE_IDS);
        expect(pruned.roles).toEqual({ admin: "111" });
        expect(pruned.categories).toEqual({ meta: "333" });
        expect(pruned.channels).toEqual({ general: "444" });
        expect(pruned.webhooks).toEqual({ gh: "555" });
    });

    it("keeps live ids unchanged", () => {
        const refs = { categories: {}, channels: { general: "444" }, roles: { admin: "111" }, webhooks: {} };
        const live = { categories: [], channels: [{ id: "444" }], roles: [{ id: "111" }, { id: "888" }], webhooks: [] };
        const pruned = pruneRefs(refs, live);
        expect(pruned.roles).toEqual({ admin: "111" });
        expect(pruned.channels).toEqual({ general: "444" });
    });
});

const baseState = {
    categories: [{ id: "C1", name: "📢Updates" }],
    channels: [
        { id: "CH1", name: RELEASE_NOTES, parentId: "C1" },
        { id: "CH2", name: "📜rules-gate", parentId: null },
    ],
    guild: { id: "GUILD" },
    roles: [
        { id: "R1", name: "Admin" },
        { id: "R2", name: "User" },
    ],
    webhooks: [{ channelId: "CH1", id: "WH1", name: "github" }],
};

describe("buildRefMap seeding", () => {
    it("seeds @everyone from guild id", () => {
        const map = buildRefMap({}, baseState, null);
        expect(map.roles["@everyone"]).toBe("GUILD");
    });

    it("bootstrap skips entries that have an explicit id", () => {
        const config = { roles: [{ id: "EXPLICIT", name: "Admin", ref: "admin" }] };
        const map = buildRefMap(config, baseState, null);
        expect(map.roles["admin"]).toBe("EXPLICIT");
    });
});

describe("buildRefMap persisted refs", () => {
    it("config explicit id wins over persisted", () => {
        const config = { roles: [{ id: "CONFIG_WIN", name: "Admin", ref: "admin" }] };
        const persisted = { categories: {}, channels: {}, roles: { admin: "PERSISTED" }, webhooks: {} };
        const map = buildRefMap(config, baseState, persisted);
        expect(map.roles["admin"]).toBe("CONFIG_WIN");
    });

    it("persisted populates refs without re-doing name lookup", () => {
        const config = { roles: [{ name: "AdminRenamed", ref: "admin" }] };
        const persisted = { categories: {}, channels: {}, roles: { admin: "R1" }, webhooks: {} };
        const map = buildRefMap(config, baseState, persisted);
        expect(map.roles["admin"]).toBe("R1");
    });

    it("bootstrap does NOT fire when persisted is supplied (even if empty)", () => {
        const config = { roles: [{ name: "Admin", ref: "admin" }] };
        const persisted = { categories: {}, channels: {}, roles: {}, webhooks: {} };
        const map = buildRefMap(config, baseState, persisted);
        expect(map.roles["admin"]).toBeUndefined();
    });
});

describe("buildRefMap bootstrap", () => {
    it("bootstrap fires when persisted is null — seeds by name", () => {
        const config = {
            categories: [{ channels: [{ name: RELEASE_NOTES, ref: "news" }], name: "📢Updates", ref: "updates" }],
            roles: [{ name: "Admin", ref: "admin" }],
            rootChannels: [{ name: "📜rules-gate", ref: "rules" }],
        };
        const map = buildRefMap(config, baseState, null);
        expect(map.roles["admin"]).toBe("R1");
        expect(map.categories["updates"]).toBe("C1");
        expect(map.channels["news"]).toBe("CH1");
        expect(map.channels["rules"]).toBe("CH2");
    });

    it("takes the first of two live rows with one name", () => {
        const state = { ...baseState, roles: [...baseState.roles, { id: "R9", name: "Admin" }] };
        const map = buildRefMap({ roles: [{ name: "Admin", ref: "admin" }] }, state, null);
        expect(map.roles["admin"]).toBe("R1");
    });
});

describe("buildRefMap channels by category", () => {
    it("keeps channels of one name apart by their category", () => {
        const state = {
            ...baseState,
            channels: [{ id: "CH3", name: RELEASE_NOTES, parentId: null }, ...baseState.channels],
        };
        const config = {
            categories: [{ channels: [{ name: RELEASE_NOTES, ref: "news" }], name: "📢Updates", ref: "updates" }],
            rootChannels: [{ name: RELEASE_NOTES, ref: "top" }],
        };
        const map = buildRefMap(config, state, null);
        expect(map.channels).toEqual({ news: "CH1", top: "CH3" });
    });

    it("leaves a channel of an unknown category without an id", () => {
        const config = {
            categories: [{ channels: [{ name: "📜rules-gate", ref: "rules" }], name: "Unknown", ref: "unknown" }],
        };
        const map = buildRefMap(config, baseState, null);
        expect(map.channels["rules"]).toBeUndefined();
    });
});

describe("buildRefMap webhooks", () => {
    it("webhook bootstrap requires persisted parent channel ref", () => {
        const config = { webhooks: [{ channel: "news", name: "github", ref: "gh" }] };
        const persisted = { categories: {}, channels: { news: "CH1" }, roles: {}, webhooks: {} };
        const map = buildRefMap(config, baseState, persisted);
        expect(map.webhooks["gh"]).toBe("WH1");
    });
});

const persistedSample = {
    categories: { updates: "C1" },
    channels: { news: "CH1", rules: "CH2" },
    roles: { admin: "R1", verified: "R2" },
    webhooks: { gh: "WH1" },
};

describe("validatePatchConfig entity refs", () => {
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

    it("with null persisted (no sidecar), every non-_new ref is unresolved", () => {
        const config = { mode: "patch", roles: [{ name: "Admin", ref: "admin" }] };
        const result = validatePatchConfig(config, null);
        expect(result.valid).toBe(false);
    });
});

describe("validatePatchConfig new refs", () => {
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
});

const permissionPatch = (channel: string, role: string) => ({
    mode: "patch",
    permissions: [{ allow: "ViewChannel", channel, role }],
});

describe("validatePatchConfig permission refs", () => {
    it("rejects permissions channel ref not in persisted", () => {
        const result = validatePatchConfig(permissionPatch("ghost", "admin"), persistedSample);
        expect(result.valid).toBe(false);
        expect(result.errors[0]).toContain("permissions.channel ghost");
    });

    it("rejects permissions role ref not in persisted", () => {
        const result = validatePatchConfig(permissionPatch("news", "ghost"), persistedSample);
        expect(result.valid).toBe(false);
        expect(result.errors[0]).toContain("permissions.role ghost");
    });

    it("accepts @everyone in permissions role", () => {
        expect(validatePatchConfig(permissionPatch("news", "@everyone"), persistedSample).valid).toBe(true);
    });

    it("permissions can reference category refs as channel", () => {
        expect(validatePatchConfig(permissionPatch("updates", "admin"), persistedSample).valid).toBe(true);
    });
});

describe("validatePatchConfig message refs", () => {
    it("rejects messages channel ref not in persisted", () => {
        const config = { messages: [{ channel: "ghost", content: "hi", idempotencyKey: "k1" }], mode: "patch" };
        const result = validatePatchConfig(config, persistedSample);
        expect(result.valid).toBe(false);
        expect(result.errors[0]).toContain("messages.channel ghost");
    });
});
