import { describe, expect, it } from "vitest";
import { computeDiff } from "../builders/difference.builder.ts";
import { encodePermissions } from "../converters/permission.converter.ts";
import { countOps } from "../formatters/operation.formatter.ts";
import type { GuildConfig } from "../types/preset.types.ts";
import type { GuildState, StateChannel, StateGuild } from "../types/guild.types.ts";

const RELEASE_NOTES = "🚀release-notes";

const CHANNELS: StateChannel[] = [
    {
        id: "CH1",
        name: RELEASE_NOTES,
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
];

const GUILD: StateGuild = {
    bannerUrl: null,
    description: null,
    filter: 0,
    iconUrl: null,
    id: "GUILD",
    name: "g",
    notifications: 0,
    splashUrl: null,
    verification: 0,
};

const baseState = function baseState(): GuildState {
    return {
        categories: [{ id: "C1", name: "📢Updates", overwrites: [], position: 0 }],
        channels: CHANNELS.map((ch) => ({ ...ch })),
        guild: GUILD,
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

const NO_REFS = { categories: {}, channels: {}, roles: {}, webhooks: {} };

const updatesCategory = (channel: { name: string; type: string }) => ({
    categories: [{ channels: [{ ...channel, ref: "news" }], name: "📢Updates", ref: "updates" }],
});

const COUNTED: [string, GuildConfig][] = [
    ["categoryDelete=1", { delete: { categories: ["C1"] } }],
    ["roleDelete=1", { delete: { roles: ["R1"] } }],
    ["guild=1", { guild: { description: "new" } }],
    ["channelDelete=2, categoryDelete=1", { mode: "preset" }],
    ["channelDelete=2, categoryDelete=1", { mode: "preset", delete: { channels: ["CH1", "CH1"], categories: ["C1"] } }],
    ["none", {}],
];

describe("the count a preview shows", () => {
    it.each(COUNTED)("holds %s", (summary, config) => {
        const { diff } = computeDiff(config, baseState(), NO_REFS);
        expect(countOps(diff).summary).toBe(summary);
    });
});

describe("a webhook no preset names", () => {
    it.each([
        ["delete" as const, [{ id: "WH1", name: "github" }]],
        ["keep" as const, []],
    ])("is listed for deletion by the policy alone: %s", (orphanWebhooks, listed) => {
        const { diff } = computeDiff({ mode: "preset", policy: { orphanWebhooks } }, baseState(), NO_REFS);
        expect(diff.delete.webhooks).toEqual(listed);
    });
});

describe("the channels a deleted category takes along", () => {
    it("are none when the category is only unlisted and the policy keeps its channels", () => {
        const config = { mode: "preset" as const, policy: { orphanChannels: "keep" as const } };
        const { diff } = computeDiff(config, baseState(), NO_REFS);
        expect(diff.delete.channels).toEqual([]);
        expect(diff.delete.categories).toMatchObject([{ children: [], id: "C1" }]);
    });

    it("are all of them when the category is named for deletion", () => {
        const { diff } = computeDiff({ delete: { categories: ["C1"] } }, baseState(), NO_REFS);
        expect(diff.delete.categories).toMatchObject([{ children: [{ id: "CH1" }], id: "C1" }]);
    });
});

describe("rename detection for roles", () => {
    it("role ref persisted + name differs → emits update with changes.name", () => {
        const config = { roles: [{ name: "AdminRenamed", ref: "admin" }] };
        const { diff } = computeDiff(config, baseState(), { ...NO_REFS, roles: { admin: "R1" } });
        expect(diff.roles.update).toHaveLength(1);
        expect(diff.roles.update[0]?.changes.name).toBe("AdminRenamed");
        expect(diff.roles.create).toHaveLength(0);
    });

    it("role ref persisted + name same → no update", () => {
        const config = { roles: [{ name: "Admin", ref: "admin" }] };
        const { diff } = computeDiff(config, baseState(), { ...NO_REFS, roles: { admin: "R1" } });
        expect(diff.roles.update).toHaveLength(0);
        expect(diff.roles.create).toHaveLength(0);
    });

    it("role ref missing in persisted but name matches state → bootstrap seeds, no update", () => {
        const config = { roles: [{ name: "Admin", ref: "admin" }] };
        const { diff } = computeDiff(config, baseState(), null);
        expect(diff.roles.update).toHaveLength(0);
        expect(diff.roles.create).toHaveLength(0);
    });
});

describe("rename detection for categories and channels", () => {
    it("category ref persisted + name differs → emits category update", () => {
        const config = { categories: [{ name: "📣News", ref: "updates" }] };
        const { diff } = computeDiff(config, baseState(), { ...NO_REFS, categories: { updates: "C1" } });
        expect(diff.categories.update).toHaveLength(1);
        expect(diff.categories.update[0]?.changes.name).toBe("📣News");
        expect(diff.categories.create).toHaveLength(0);
    });

    it("child channel ref persisted + name differs → emits channel update with name", () => {
        const config = updatesCategory({ name: "📣announcements", type: "text" });
        const persisted = { ...NO_REFS, categories: { updates: "C1" }, channels: { news: "CH1" } };
        const { diff } = computeDiff(config, baseState(), persisted);
        expect(diff.channels.update).toHaveLength(1);
        expect(diff.channels.update[0]?.changes.name).toBe("📣announcements");
        expect(diff.channels.create).toHaveLength(0);
    });
});

describe("channel type and parent changes", () => {
    it("channel type change → delete + create (not update)", () => {
        const config = updatesCategory({ name: RELEASE_NOTES, type: "forum" });
        const persisted = { ...NO_REFS, categories: { updates: "C1" }, channels: { news: "CH1" } };
        const { diff } = computeDiff(config, baseState(), persisted);
        expect(diff.channels.create).toHaveLength(1);
        expect(diff.channels.create[0]?.type).toBe("forum");
        expect(diff.delete.channels).toHaveLength(1);
        expect(diff.delete.channels[0]?.reason).toBe("type-change");
        expect(diff.channels.update).toHaveLength(0);
    });

    it("child channel ref persisted + moved to new parent → emits parent change", () => {
        const state = baseState();
        state.categories.push({ id: "C2", name: "🌐Community", overwrites: [], position: 1 });
        const channels = [{ name: RELEASE_NOTES, ref: "news", type: "text" }];
        const config = { categories: [{ channels, name: "🌐Community", ref: "community" }] };
        const persisted = { ...NO_REFS, categories: { community: "C2" }, channels: { news: "CH1" } };
        const { diff } = computeDiff(config, state, persisted);
        expect(diff.channels.update).toHaveLength(1);
        expect(diff.channels.update[0]?.changes.parent).toBe("C2");
    });
});

const HELD_REFS = {
    categories: { updates: "C1" },
    channels: { news: "CH1" },
    roles: { admin: "R1" },
    webhooks: { gh: "WH1" },
};

describe("a replaced channel", () => {
    it("a replaced channel keeps its category, its denied right, its message and its webhook", () => {
        const denied = encodePermissions("ViewChannel").toString();
        const state = baseState();
        const overwrites = [{ allowBits: "0", denyBits: denied, targetId: "R1", targetType: "role" as const }];
        state.channels = state.channels.map((ch) => (ch.id === "CH1" ? { ...ch, overwrites } : ch));
        const config = {
            ...updatesCategory({ name: RELEASE_NOTES, type: "forum" }),
            messages: [{ channel: RELEASE_NOTES, content: "hello", idempotencyKey: "k" }],
            permissions: [{ channel: "news", deny: "ViewChannel", role: "admin" }],
            webhooks: [{ channel: "news", name: "github", ref: "gh" }],
        };
        const { diff } = computeDiff(config, state, HELD_REFS);
        expect(diff.channels.create[0]).toMatchObject({
            formerRights: overwrites,
            parentRef: "updates",
            replacesId: "CH1",
        });
        expect(diff.permissions.set).toHaveLength(1);
        expect(diff.permissions.set[0]).toMatchObject({ channel: "news", channelId: null, denyBits: denied });
        expect(diff.messages.send[0]).toMatchObject({ channel: "news", channelId: null });
        expect(diff.webhooks.update[0]?.changes.channel).toBe("pending:news");
        expect(diff.delete.channels[0]?.replacedBy).toBe("news");
    });
});

describe("a webhook beside a replaced channel", () => {
    it("a new webhook waits for the replaced channel, and a neighbour keeps its own", () => {
        const config = {
            ...updatesCategory({ name: RELEASE_NOTES, type: "forum" }),
            messages: [{ channel: "rules", content: "hello", idempotencyKey: "k" }],
            webhooks: [
                { channel: "news", name: "first", ref: "first" },
                { channel: "rules", name: "second", ref: "second" },
            ],
        };
        const persisted = { ...NO_REFS, categories: { updates: "C1" }, channels: { news: "CH1", rules: "CH2" } };
        const { diff } = computeDiff(config, baseState(), persisted);
        expect(diff.webhooks.create.map((w) => w.channelId)).toEqual([null, "CH2"]);
        expect(diff.messages.send[0]?.channelId).toBe("CH2");
    });
});

describe("a guided start beside a replaced channel", () => {
    it("a guided start that names a replaced channel is sent again", () => {
        const state = baseState();
        state.onboarding = { defaultChannelIds: ["CH1"], enabled: true, mode: 0, prompts: [] };
        const onboarding = { defaultChannels: ["news"], enabled: true, mode: 0, prompts: [] };
        const persisted = { ...NO_REFS, categories: { updates: "C1" }, channels: { news: "CH1" } };
        const planned = (type: string) =>
            computeDiff({ ...updatesCategory({ name: RELEASE_NOTES, type }), onboarding }, state, persisted).diff;
        expect(planned("text").onboarding).toBeNull();
        expect(planned("forum").onboarding?.payload).toEqual(onboarding);
    });
});

describe("rename detection for webhooks", () => {
    it("webhook ref persisted + name differs → emits webhook update", () => {
        const config = { webhooks: [{ channel: "news", name: "github-archive", ref: "gh" }] };
        const persisted = { ...NO_REFS, channels: { news: "CH1" }, webhooks: { gh: "WH1" } };
        const { diff } = computeDiff(config, baseState(), persisted);
        expect(diff.webhooks.update).toHaveLength(1);
        expect(diff.webhooks.update[0]?.changes.name).toBe("github-archive");
        expect(diff.webhooks.create).toHaveLength(0);
    });

    it("webhook ref persisted + channel differs → emits webhook channel change", () => {
        const config = { webhooks: [{ channel: "rules", name: "github", ref: "gh" }] };
        const persisted = { ...NO_REFS, channels: { news: "CH1", rules: "CH2" }, webhooks: { gh: "WH1" } };
        const { diff } = computeDiff(config, baseState(), persisted);
        expect(diff.webhooks.update).toHaveLength(1);
        expect(diff.webhooks.update[0]?.changes.channel).toBe("CH2");
    });
});
