import { describe, expect, it } from "vitest";
import { computeDiff } from "../../src/applier/diff-computer.ts";

const baseState = function baseState() {
    return {
        categories: [{ id: "C1", name: "📢Updates", overwrites: [], position: 0 }],
        channels: [
            {
                id: "CH1",
                name: "🚀release-notes",
                nsfw: false,
                overwrites: [],
                parentId: "C1",
                position: 0,
                slowmode: null,
                topic: null,
                type: "text",
            },
            {
                id: "CH2",
                name: "📜rules-gate",
                nsfw: false,
                overwrites: [],
                parentId: null,
                position: 0,
                slowmode: null,
                topic: null,
                type: "text",
            },
        ],
        guild: {
            bannerUrl: null,
            description: null,
            filter: 0,
            iconUrl: null,
            id: "GUILD",
            name: "g",
            notifications: 0,
            splashUrl: null,
            verification: 0,
        },
        onboarding: null,
        roles: [
            {
                color: "#000000",
                hoist: false,
                id: "R1",
                managed: false,
                mentionable: false,
                name: "Admin",
                permsBits: "0",
                position: 5,
            },
        ],
        webhooks: [{ channelId: "CH1", id: "WH1", name: "github" }],
    };
};

describe("rename detection (ref-first lookup)", () => {
    it("role ref persisted + name differs → emits update with changes.name", () => {
        const config = { roles: [{ name: "AdminRenamed", ref: "admin" }] };
        const persisted = { categories: {}, channels: {}, roles: { admin: "R1" }, webhooks: {} };
        const { diff } = computeDiff(config, baseState(), persisted);
        expect(diff.roles.update).toHaveLength(1);
        expect(diff.roles.update[0].changes.name).toBe("AdminRenamed");
        expect(diff.roles.create).toHaveLength(0);
    });

    it("role ref persisted + name same → no update", () => {
        const config = { roles: [{ name: "Admin", ref: "admin" }] };
        const persisted = { categories: {}, channels: {}, roles: { admin: "R1" }, webhooks: {} };
        const { diff } = computeDiff(config, baseState(), persisted);
        expect(diff.roles.update).toHaveLength(0);
        expect(diff.roles.create).toHaveLength(0);
    });

    it("role ref missing in persisted but name matches state → bootstrap seeds, no update", () => {
        const config = { roles: [{ name: "Admin", ref: "admin" }] };
        const { diff } = computeDiff(config, baseState(), null);
        expect(diff.roles.update).toHaveLength(0);
        expect(diff.roles.create).toHaveLength(0);
    });

    it("category ref persisted + name differs → emits category update", () => {
        const config = { categories: [{ name: "📣News", ref: "updates" }] };
        const persisted = { categories: { updates: "C1" }, channels: {}, roles: {}, webhooks: {} };
        const { diff } = computeDiff(config, baseState(), persisted);
        expect(diff.categories.update).toHaveLength(1);
        expect(diff.categories.update[0].changes.name).toBe("📣News");
        expect(diff.categories.create).toHaveLength(0);
    });

    it("child channel ref persisted + name differs → emits channel update with name", () => {
        const config = {
            categories: [
                {
                    channels: [{ name: "📣announcements", ref: "news", type: "text" }],
                    name: "📢Updates",
                    ref: "updates",
                },
            ],
        };
        const persisted = { categories: { updates: "C1" }, channels: { news: "CH1" }, roles: {}, webhooks: {} };
        const { diff } = computeDiff(config, baseState(), persisted);
        expect(diff.channels.update).toHaveLength(1);
        expect(diff.channels.update[0].changes.name).toBe("📣announcements");
        expect(diff.channels.create).toHaveLength(0);
    });

    it("channel type change → delete + create (not update)", () => {
        const config = {
            categories: [
                {
                    channels: [{ name: "🚀release-notes", ref: "news", type: "forum" }],
                    name: "📢Updates",
                    ref: "updates",
                },
            ],
        };
        const persisted = { categories: { updates: "C1" }, channels: { news: "CH1" }, roles: {}, webhooks: {} };
        const { diff } = computeDiff(config, baseState(), persisted);
        expect(diff.channels.create).toHaveLength(1);
        expect(diff.channels.create[0].type).toBe("forum");
        expect(diff.delete.channels).toHaveLength(1);
        expect(diff.delete.channels[0].reason).toBe("type-change");
        expect(diff.channels.update).toHaveLength(0);
    });

    it("child channel ref persisted + moved to new parent → emits parent change", () => {
        const state = baseState();
        state.categories.push({ id: "C2", name: "🌐Community", overwrites: [], position: 1 });
        const config = {
            categories: [
                {
                    channels: [{ name: "🚀release-notes", ref: "news", type: "text" }],
                    name: "🌐Community",
                    ref: "community",
                },
            ],
        };
        const persisted = { categories: { community: "C2" }, channels: { news: "CH1" }, roles: {}, webhooks: {} };
        const { diff } = computeDiff(config, state, persisted);
        expect(diff.channels.update).toHaveLength(1);
        expect(diff.channels.update[0].changes.parent).toBe("C2");
    });

    it("webhook ref persisted + name differs → emits webhook update", () => {
        const config = { webhooks: [{ channel: "news", name: "github-archive", ref: "gh" }] };
        const persisted = { categories: {}, channels: { news: "CH1" }, roles: {}, webhooks: { gh: "WH1" } };
        const { diff } = computeDiff(config, baseState(), persisted);
        expect(diff.webhooks.update).toHaveLength(1);
        expect(diff.webhooks.update[0].changes.name).toBe("github-archive");
        expect(diff.webhooks.create).toHaveLength(0);
    });

    it("webhook ref persisted + channel differs → emits webhook channel change", () => {
        const state = baseState();
        const config = { webhooks: [{ channel: "rules", name: "github", ref: "gh" }] };
        const persisted = {
            categories: {},
            channels: { news: "CH1", rules: "CH2" },
            roles: {},
            webhooks: { gh: "WH1" },
        };
        const { diff } = computeDiff(config, state, persisted);
        expect(diff.webhooks.update).toHaveLength(1);
        expect(diff.webhooks.update[0].changes.channel).toBe("CH2");
    });
});
