import { describe, expect, it } from "vitest";
import { computeDiff } from "../builders/difference.builder.ts";
import { slugify } from "../formatters/slug.formatter.ts";
import { stateToConfig } from "../generators/guild.generator.ts";
import type { GuildState, StateChannel, StateGuild, StateRole } from "../types/guild.types.ts";

const RELEASE_NOTES_SLUG = "release-notes";
const RELEASE_NOTES_NAME = `🚀${RELEASE_NOTES_SLUG}`;

describe("slugify", () => {
    it("strips leading emoji", () => {
        expect(slugify("📢Updates")).toBe("updates");
    });

    it("lowercases ASCII", () => {
        expect(slugify("ReleaseNotes")).toBe("releasenotes");
    });

    it("converts non-ASCII separators to dashes", () => {
        expect(slugify("release notes")).toBe(RELEASE_NOTES_SLUG);
    });

    it("collapses multiple dashes", () => {
        expect(slugify("a  b  c")).toBe("a-b-c");
    });

    it("trims trailing dashes", () => {
        expect(slugify("foo!!!")).toBe("foo");
    });

    it("falls back to default for empty result", () => {
        expect(slugify("🎮🎲🎯")).toBe("entity");
    });

    it("handles emoji prefix + ASCII text", () => {
        expect(slugify(RELEASE_NOTES_NAME)).toBe(RELEASE_NOTES_SLUG);
    });
});

const CHANNELS: StateChannel[] = [
    {
        id: "CH1",
        name: RELEASE_NOTES_NAME,
        nsfw: false,
        overwrites: [],
        parentId: "C1",
        position: 0,
        slowmode: null,
        topic: "notes",
        type: "text",
    },
    {
        id: "CH2",
        name: "📜rules",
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
    description: "desc",
    filter: 0,
    iconUrl: null,
    id: "G1",
    name: "TestGuild",
    notifications: 0,
    splashUrl: null,
    verification: 0,
};

const ROLES: StateRole[] = [
    {
        color: "#000000",
        hoist: false,
        id: "G1",
        managed: false,
        mentionable: false,
        name: "@everyone",
        permsBits: "0",
        position: 0,
    },
    {
        color: "#ff0000",
        hoist: true,
        id: "R1",
        managed: false,
        mentionable: false,
        name: "Admin",
        permsBits: "8",
        position: 5,
    },
    {
        color: "#00ff00",
        hoist: false,
        id: "R2",
        managed: true,
        mentionable: false,
        name: "Bot",
        permsBits: "0",
        position: 1,
    },
];

function item<T>(list: T[] | undefined, index = 0): T {
    const found = list?.[index];
    if (found === undefined) {
        throw new Error(`no item at ${index}`);
    }
    return found;
}

const minimalState = function minimalState(): GuildState {
    return {
        categories: [
            {
                id: "C1",
                name: "📢Updates",
                overwrites: [{ allowBits: "1024", denyBits: "0", targetId: "G1", targetType: "role" }],
                position: 0,
            },
        ],
        channels: [...CHANNELS],
        guild: GUILD,
        onboarding: null,
        roles: ROLES,
        webhooks: [{ channelId: "CH1", id: "WH1", name: "github" }],
    };
};

describe("stateToConfig entities", () => {
    it("emits roles[] with synthesized refs (skip @everyone + managed)", () => {
        const config = stateToConfig(minimalState());
        expect(config.roles).toHaveLength(1);
        expect(item(config.roles).ref).toBe("admin");
        expect(item(config.roles).name).toBe("Admin");
    });

    it("emits categories[] with nested channels", () => {
        const config = stateToConfig(minimalState());
        expect(config.categories).toHaveLength(1);
        expect(item(config.categories).ref).toBe("updates");
        expect(item(config.categories).channels).toHaveLength(1);
        expect(item(item(config.categories).channels).ref).toBe(RELEASE_NOTES_SLUG);
    });

    it("emits rootChannels[] for parentless channels", () => {
        const config = stateToConfig(minimalState());
        expect(config.rootChannels).toHaveLength(1);
        expect(item(config.rootChannels).ref).toBe("rules");
    });
});

describe("stateToConfig references", () => {
    it("emits permissions[] with reverse-resolved role + channel refs", () => {
        const config = stateToConfig(minimalState());
        expect(config.permissions).toHaveLength(1);
        expect(item(config.permissions).channel).toBe("updates");
        expect(item(config.permissions).role).toBe("@everyone");
        expect(item(config.permissions).allow).toContain("ViewChannel");
    });

    it("emits webhooks[] with reverse-resolved channel ref", () => {
        const config = stateToConfig(minimalState());
        expect(config.webhooks).toHaveLength(1);
        expect(item(config.webhooks).channel).toBe(RELEASE_NOTES_SLUG);
    });
});

describe("stateToConfig options", () => {
    it("includes mode in output", () => {
        expect(stateToConfig(minimalState(), { mode: "patch" }).mode).toBe("patch");
    });

    it("defaults mode to preset", () => {
        expect(stateToConfig(minimalState()).mode).toBe("preset");
    });

    it("includeIds=true adds id field to entries", () => {
        const config = stateToConfig(minimalState(), { includeIds: true });
        expect(item(config.roles).id).toBe("R1");
        expect(item(config.categories).id).toBe("C1");
        expect(item(item(config.categories).channels).id).toBe("CH1");
        expect(item(config.rootChannels).id).toBe("CH2");
    });

    it("skipOverwrites=true omits permissions", () => {
        expect(stateToConfig(minimalState(), { includeOverwrites: false }).permissions).toHaveLength(0);
    });
});

describe("stateToConfig onboarding", () => {
    it("names channels and roles by reference, and differs in nothing from the server it was read from", () => {
        const state = minimalState();
        const answer = {
            channelIds: ["CH1"],
            description: "notes",
            emoji: "💡",
            id: "O1",
            roleIds: ["R1"],
            title: "Using",
        };
        const prompt = { inOnboarding: true, required: false, singleSelect: true, title: "Why?", type: 0 };
        state.onboarding = {
            defaultChannelIds: ["CH2"],
            enabled: true,
            mode: 0,
            prompts: [{ ...prompt, id: "P1", options: [answer] }],
        };
        const config = stateToConfig(state);
        const found = item(item(config.onboarding?.prompts).options);
        expect(found).toEqual({
            channels: [RELEASE_NOTES_SLUG],
            description: "notes",
            emoji: "💡",
            roles: ["admin"],
            title: "Using",
        });
        expect(computeDiff(config, state, null).diff.onboarding).toBeNull();
    });
});

describe("stateToConfig slugs", () => {
    it("slug collision suffix on duplicate names", () => {
        const state = minimalState();
        state.channels.push({
            id: "CH3",
            name: RELEASE_NOTES_NAME,
            nsfw: false,
            overwrites: [],
            parentId: "C1",
            position: 1,
            slowmode: null,
            topic: null,
            type: "text",
        });
        const config = stateToConfig(state);
        const channels = item(config.categories).channels;
        expect(channels).toHaveLength(2);
        expect(item(channels).ref).toBe(RELEASE_NOTES_SLUG);
        expect(item(channels, 1).ref).toBe(`${RELEASE_NOTES_SLUG}-2`);
    });
});
