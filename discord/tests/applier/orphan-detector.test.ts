import { describe, expect, it } from "vitest";
import { detectOrphans, mergePolicy } from "../../src/applier/orphan-detector.ts";

function state() {
    return {
        guild: { id: "G1" },
        roles: [
            { id: "G1", name: "@everyone", managed: false, position: 0 },
            { id: "BOT_ROLE", name: "BridgeBot", managed: true, position: 99 },
            { id: "R1", name: "Admin", managed: false, position: 5 },
            { id: "R2", name: "Old Role", managed: false, position: 3 },
        ],
        categories: [
            { id: "C1", name: "Cat A" },
            { id: "C2", name: "Old Cat" },
        ],
        channels: [
            { id: "CH1", name: "general", parentId: "C1" },
            { id: "CH2", name: "abandoned", parentId: "C2" },
        ],
        webhooks: [
            { id: "WH1", name: "github", channelId: "CH1" },
            { id: "WH2", name: "stale-hook", channelId: "CH2" },
        ],
    };
}

const refMapWithAdminOnly = {
    roles: { admin: "R1" },
    categories: { catA: "C1" },
    channels: { general: "CH1" },
    webhooks: { gh: "WH1" },
};

const configWithAdminOnly = {
    roles: [{ ref: "admin", name: "Admin" }],
    categories: [{ ref: "catA", name: "Cat A", channels: [{ ref: "general", name: "general", type: "text" }] }],
    webhooks: [{ ref: "gh", channel: "general", name: "github" }],
};

describe("detectOrphans", () => {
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
        s.roles.push({ id: "ABOVE_BOT", name: "Owner", managed: false, position: 200 });
        const orphans = detectOrphans(configWithAdminOnly, s, refMapWithAdminOnly, policy);
        expect(orphans.roles.map((r) => r.id)).not.toContain("ABOVE_BOT");
    });

    it("never orphans _external entries", () => {
        const config = { categories: [{ ref: "extCat", name: "Old Cat", id: "C2", _external: true }] };
        const orphans = detectOrphans(config, state(), refMapWithAdminOnly);
        expect(orphans.categories.map((c) => c.id)).not.toContain("C2");
    });

    it("attaches category children for cascade preview", () => {
        const orphans = detectOrphans(configWithAdminOnly, state(), refMapWithAdminOnly);
        const catC2 = orphans.categories.find((c) => c.id === "C2");
        expect(catC2?.children).toHaveLength(1);
        expect(catC2?.children[0].id).toBe("CH2");
    });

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
