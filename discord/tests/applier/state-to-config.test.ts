import { describe, expect, it } from "vitest";
import { slugify } from "../../src/applier/slugifier.ts";
import { stateToConfig } from "../../src/applier/state-to-config.ts";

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

const minimalState = function minimalState() {
    return {
        categories: [
            {
                id: "C1",
                name: "📢Updates",
                overwrites: [{ allowBits: "1024", denyBits: "0", targetId: "G1", targetType: "role" }],
                position: 0,
            },
        ],
        channels: [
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
        ],
        guild: {
            bannerUrl: null,
            description: "desc",
            filter: 0,
            iconUrl: null,
            id: "G1",
            name: "TestGuild",
            notifications: 0,
            splashUrl: null,
            verification: 0,
        },
        onboarding: null,
        roles: [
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
        ],
        webhooks: [{ channelId: "CH1", id: "WH1", name: "github" }],
    };
};

describe("stateToConfig", () => {
    it("emits roles[] with synthesized refs (skip @everyone + managed)", () => {
        const config = stateToConfig(minimalState());
        expect(config.roles).toHaveLength(1);
        expect(config.roles[0].ref).toBe("admin");
        expect(config.roles[0].name).toBe("Admin");
    });

    it("emits categories[] with nested channels", () => {
        const config = stateToConfig(minimalState());
        expect(config.categories).toHaveLength(1);
        expect(config.categories[0].ref).toBe("updates");
        expect(config.categories[0].channels).toHaveLength(1);
        expect(config.categories[0].channels[0].ref).toBe(RELEASE_NOTES_SLUG);
    });

    it("emits rootChannels[] for parentless channels", () => {
        const config = stateToConfig(minimalState());
        expect(config.rootChannels).toHaveLength(1);
        expect(config.rootChannels[0].ref).toBe("rules");
    });

    it("emits permissions[] with reverse-resolved role + channel refs", () => {
        const config = stateToConfig(minimalState());
        expect(config.permissions).toHaveLength(1);
        expect(config.permissions[0].channel).toBe("updates");
        expect(config.permissions[0].role).toBe("@everyone");
        expect(config.permissions[0].allow).toContain("ViewChannel");
    });

    it("emits webhooks[] with reverse-resolved channel ref", () => {
        const config = stateToConfig(minimalState());
        expect(config.webhooks).toHaveLength(1);
        expect(config.webhooks[0].channel).toBe(RELEASE_NOTES_SLUG);
    });

    it("includes mode in output", () => {
        const config = stateToConfig(minimalState(), { mode: "patch" });
        expect(config.mode).toBe("patch");
    });

    it("defaults mode to preset", () => {
        const config = stateToConfig(minimalState());
        expect(config.mode).toBe("preset");
    });

    it("includeIds=true adds id field to entries", () => {
        const config = stateToConfig(minimalState(), { includeIds: true });
        expect(config.roles[0].id).toBe("R1");
        expect(config.categories[0].id).toBe("C1");
        expect(config.categories[0].channels[0].id).toBe("CH1");
        expect(config.rootChannels[0].id).toBe("CH2");
    });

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
        expect(config.categories[0].channels).toHaveLength(2);
        expect(config.categories[0].channels[0].ref).toBe(RELEASE_NOTES_SLUG);
        expect(config.categories[0].channels[1].ref).toBe(`${RELEASE_NOTES_SLUG}-2`);
    });

    it("skipOverwrites=true omits permissions", () => {
        const config = stateToConfig(minimalState(), { includeOverwrites: false });
        expect(config.permissions).toHaveLength(0);
    });
});
