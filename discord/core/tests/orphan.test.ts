import { describe, expect, it } from "vitest";
import { detectOrphans, mergePolicy } from "../inspectors/orphan.inspector.ts";

const state = function state() {
    return {
        categories: [
            { id: "C1", name: "Cat A" },
            { id: "C2", name: "Old Cat" },
        ],
        channels: [
            { id: "CH1", name: "general", parentId: "C1" },
            { id: "CH2", name: "abandoned", parentId: "C2" },
        ],
        guild: { id: "G1" },
        roles: [
            { id: "G1", managed: false, name: "@everyone", position: 0 },
            { id: "BOT_ROLE", managed: true, name: "BridgeBot", position: 99 },
            { id: "R1", managed: false, name: "Admin", position: 5 },
            { id: "R2", managed: false, name: "Old Role", position: 3 },
        ],
        webhooks: [
            { channelId: "CH1", id: "WH1", name: "github" },
            { channelId: "CH2", id: "WH2", name: "stale-hook" },
        ],
    };
};

const refMapWithAdminOnly = {
    categories: { catA: "C1" },
    channels: { general: "CH1" },
    roles: { admin: "R1" },
    webhooks: { gh: "WH1" },
};

const configWithAdminOnly = {
    categories: [{ channels: [{ name: "general", ref: "general", type: "text" }], name: "Cat A", ref: "catA" }],
    roles: [{ name: "Admin", ref: "admin" }],
    webhooks: [{ channel: "general", name: "github", ref: "gh" }],
};

describe("detectOrphans under the default policy", () => {
    it("detects orphan channel when not in refMap (default policy)", () => {
        const orphans = detectOrphans(configWithAdminOnly, state(), refMapWithAdminOnly);
        expect(orphans.channels.map((c) => c.id)).toContain("CH2");
        expect(orphans.channels.map((c) => c.id)).not.toContain("CH1");
    });

    it("detects orphan category when not in refMap", () => {
        const orphans = detectOrphans(configWithAdminOnly, state(), refMapWithAdminOnly);
        expect(orphans.categories.map((c) => c.id)).toContain("C2");
    });

    it("keeps orphan roles by default policy", () => {
        const orphans = detectOrphans(configWithAdminOnly, state(), refMapWithAdminOnly);
        expect(orphans.roles).toHaveLength(0);
    });

    it("keeps orphan webhooks by default policy", () => {
        const orphans = detectOrphans(configWithAdminOnly, state(), refMapWithAdminOnly);
        expect(orphans.webhooks).toHaveLength(0);
    });
});

describe("detectOrphans exclusions", () => {
    it("never orphans _external entries", () => {
        const config = { categories: [{ _external: true, id: "C2", name: "Old Cat", ref: "extCat" }] };
        const orphans = detectOrphans(config, state(), refMapWithAdminOnly);
        expect(orphans.categories.map((c) => c.id)).not.toContain("C2");
    });

    it("leaves a channel out when the policy keeps it and deletes its category", () => {
        const policy = mergePolicy({ orphanChannels: "keep" });
        const orphans = detectOrphans(configWithAdminOnly, state(), refMapWithAdminOnly, policy);
        expect(orphans.categories).toEqual([{ id: "C2", name: "Old Cat" }]);
        expect(orphans.channels).toHaveLength(0);
    });
});

describe("detectOrphans roles under a delete policy", () => {
    it("includes orphan roles when policy.orphanRoles=delete", () => {
        const policy = mergePolicy({ orphanRoles: "delete" });
        const orphans = detectOrphans(configWithAdminOnly, state(), refMapWithAdminOnly, policy);
        expect(orphans.roles.map((r) => r.id)).toContain("R2");
    });

    it("never orphans @everyone (id matches guild.id)", () => {
        const policy = mergePolicy({ orphanRoles: "delete" });
        const orphans = detectOrphans(configWithAdminOnly, state(), refMapWithAdminOnly, policy);
        expect(orphans.roles.map((r) => r.id)).not.toContain("G1");
    });

    it("never orphans managed roles (bot integrations)", () => {
        const policy = mergePolicy({ orphanRoles: "delete" });
        const orphans = detectOrphans(configWithAdminOnly, state(), refMapWithAdminOnly, policy);
        expect(orphans.roles.map((r) => r.id)).not.toContain("BOT_ROLE");
    });

    it("never orphans roles above bot's highest position", () => {
        const policy = mergePolicy({ orphanRoles: "delete" });
        const s = state();
        s.roles.push({ id: "ABOVE_BOT", managed: false, name: "Owner", position: 200 });
        const orphans = detectOrphans(configWithAdminOnly, s, refMapWithAdminOnly, policy);
        expect(orphans.roles.map((r) => r.id)).not.toContain("ABOVE_BOT");
    });
});

describe("detectOrphans policy keys", () => {
    it("policy.orphanChannels=keep returns empty channels", () => {
        const policy = mergePolicy({ orphanChannels: "keep" });
        const orphans = detectOrphans(configWithAdminOnly, state(), refMapWithAdminOnly, policy);
        expect(orphans.channels).toHaveLength(0);
    });

    it("policy.orphanWebhooks=delete returns webhook orphans", () => {
        const policy = mergePolicy({ orphanWebhooks: "delete" });
        const orphans = detectOrphans(configWithAdminOnly, state(), refMapWithAdminOnly, policy);
        expect(orphans.webhooks.map((w) => w.id)).toContain("WH2");
    });

    it("mergePolicy fills defaults for unset keys", () => {
        const p = mergePolicy({ orphanRoles: "delete" });
        expect(p.orphanRoles).toBe("delete");
        expect(p.orphanChannels).toBe("delete");
        expect(p.orphanWebhooks).toBe("keep");
    });
});
