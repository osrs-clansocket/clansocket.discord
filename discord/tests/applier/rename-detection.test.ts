import { describe, expect, it } from "vitest";
import { computeDiff } from "../../src/applier/diff-computer.ts";

function baseState() {
    return {
        guild: {
            id: "GUILD",
            name: "g",
            description: null,
            verification: 0,
            filter: 0,
            notifications: 0,
            iconUrl: null,
            bannerUrl: null,
            splashUrl: null,
        },
        roles: [
            {
                id: "R1",
                name: "Admin",
                color: "#000000",
                permsBits: "0",
                hoist: false,
                mentionable: false,
                position: 5,
                managed: false,
            },
        ],
        categories: [{ id: "C1", name: "📢Updates", position: 0, overwrites: [] }],
        channels: [
            {
                id: "CH1",
                name: "🚀release-notes",
                type: "text",
                parentId: "C1",
                position: 0,
                topic: null,
                slowmode: null,
                nsfw: false,
                overwrites: [],
            },
            {
                id: "CH2",
                name: "📜rules-gate",
                type: "text",
                parentId: null,
                position: 0,
                topic: null,
                slowmode: null,
                nsfw: false,
                overwrites: [],
            },
        ],
        webhooks: [{ id: "WH1", name: "github", channelId: "CH1" }],
        onboarding: null,
    };
}

describe("rename detection (ref-first lookup)", () => {
    it("role ref persisted + name differs → emits update with changes.name", () => {
        const config = { roles: [{ ref: "admin", name: "AdminRenamed" }] };
        const persisted = { roles: { admin: "R1" }, categories: {}, channels: {}, webhooks: {} };
        const { diff } = computeDiff(config, baseState(), persisted);
        expect(diff.roles.update).toHaveLength(1);
        expect(diff.roles.update[0].changes.name).toBe("AdminRenamed");
        expect(diff.roles.create).toHaveLength(0);
    });

    it("role ref persisted + name same → no update", () => {
        const config = { roles: [{ ref: "admin", name: "Admin" }] };
        const persisted = { roles: { admin: "R1" }, categories: {}, channels: {}, webhooks: {} };
        const { diff } = computeDiff(config, baseState(), persisted);
        expect(diff.roles.update).toHaveLength(0);
        expect(diff.roles.create).toHaveLength(0);
    });

    it("role ref missing in persisted but name matches state → bootstrap seeds, no update", () => {
        const config = { roles: [{ ref: "admin", name: "Admin" }] };
        const { diff } = computeDiff(config, baseState(), null);
        expect(diff.roles.update).toHaveLength(0);
        expect(diff.roles.create).toHaveLength(0);
    });

    it("category ref persisted + name differs → emits category update", () => {
        const config = { categories: [{ ref: "updates", name: "📣News" }] };
        const persisted = { roles: {}, categories: { updates: "C1" }, channels: {}, webhooks: {} };
        const { diff } = computeDiff(config, baseState(), persisted);
        expect(diff.categories.update).toHaveLength(1);
        expect(diff.categories.update[0].changes.name).toBe("📣News");
        expect(diff.categories.create).toHaveLength(0);
    });

    it("child channel ref persisted + name differs → emits channel update with name", () => {
        const config = {
            categories: [
                {
                    ref: "updates",
                    name: "📢Updates",
                    channels: [{ ref: "news", name: "📣announcements", type: "text" }],
                },
            ],
        };
        const persisted = {
            roles: {},
            categories: { updates: "C1" },
            channels: { news: "CH1" },
            webhooks: {},
        };
        const { diff } = computeDiff(config, baseState(), persisted);
        expect(diff.channels.update).toHaveLength(1);
        expect(diff.channels.update[0].changes.name).toBe("📣announcements");
        expect(diff.channels.create).toHaveLength(0);
    });

    it("channel type change → delete + create (not update)", () => {
        const config = {
            categories: [
                {
                    ref: "updates",
                    name: "📢Updates",
                    channels: [{ ref: "news", name: "🚀release-notes", type: "forum" }],
                },
            ],
        };
        const persisted = {
            roles: {},
            categories: { updates: "C1" },
            channels: { news: "CH1" },
            webhooks: {},
        };
        const { diff } = computeDiff(config, baseState(), persisted);
        expect(diff.channels.create).toHaveLength(1);
        expect(diff.channels.create[0].type).toBe("forum");
        expect(diff.delete.channels).toHaveLength(1);
        expect(diff.delete.channels[0].reason).toBe("type-change");
        expect(diff.channels.update).toHaveLength(0);
    });

    it("child channel ref persisted + moved to new parent → emits parent change", () => {
        const state = baseState();
        state.categories.push({ id: "C2", name: "🌐Community", position: 1, overwrites: [] });
        const config = {
            categories: [
                {
                    ref: "community",
                    name: "🌐Community",
                    channels: [{ ref: "news", name: "🚀release-notes", type: "text" }],
                },
            ],
        };
        const persisted = {
            roles: {},
            categories: { community: "C2" },
            channels: { news: "CH1" },
            webhooks: {},
        };
        const { diff } = computeDiff(config, state, persisted);
        expect(diff.channels.update).toHaveLength(1);
        expect(diff.channels.update[0].changes.parent).toBe("C2");
    });

    it("webhook ref persisted + name differs → emits webhook update", () => {
        const config = { webhooks: [{ ref: "gh", name: "github-archive", channel: "news" }] };
        const persisted = {
            roles: {},
            categories: {},
            channels: { news: "CH1" },
            webhooks: { gh: "WH1" },
        };
        const { diff } = computeDiff(config, baseState(), persisted);
        expect(diff.webhooks.update).toHaveLength(1);
        expect(diff.webhooks.update[0].changes.name).toBe("github-archive");
        expect(diff.webhooks.create).toHaveLength(0);
    });

    it("webhook ref persisted + channel differs → emits webhook channel change", () => {
        const state = baseState();
        const config = { webhooks: [{ ref: "gh", name: "github", channel: "rules" }] };
        const persisted = {
            roles: {},
            categories: {},
            channels: { news: "CH1", rules: "CH2" },
            webhooks: { gh: "WH1" },
        };
        const { diff } = computeDiff(config, state, persisted);
        expect(diff.webhooks.update).toHaveLength(1);
        expect(diff.webhooks.update[0].changes.channel).toBe("CH2");
    });
});
