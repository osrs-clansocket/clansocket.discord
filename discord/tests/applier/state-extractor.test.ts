import { ALL_SECTIONS, DEFAULT_SECTIONS, extractFullState } from "../../src/applier/state-extractor.ts";
import { describe, expect, it } from "vitest";

const stubGuild = function stubGuild(): any {
    const empty = { values: () => [].values() };
    return {
        afkChannelId: null,
        afkTimeout: 300,
        approximateMemberCount: null,
        approximatePresenceCount: null,
        autoModerationRules: {
            fetch: async () => {
                await Promise.resolve();
                return null;
            },
        },
        bannerURL: () => null,
        bans: {
            fetch: async () => {
                await Promise.resolve();
                return null;
            },
        },
        channels: {
            cache: empty,
            fetch: async () => {
                await Promise.resolve();
                return null;
            },
            fetchActiveThreads: async () => {
                await Promise.resolve();
                return { threads: new Map() };
            },
        },
        createdAt: new Date(0),
        defaultMessageNotifications: 0,
        description: null,
        discoverySplashURL: () => null,
        emojis: {
            fetch: async () => {
                await Promise.resolve();
                return null;
            },
        },
        explicitContentFilter: 0,
        features: [],
        fetchAuditLogs: async () => {
            await Promise.resolve();
            return null;
        },
        fetchIntegrations: async () => {
            await Promise.resolve();
            return null;
        },
        fetchOnboarding: async () => {
            await Promise.resolve();
            return null;
        },
        fetchWebhooks: async () => {
            await Promise.resolve();
            return null;
        },
        fetchWelcomeScreen: async () => {
            await Promise.resolve();
            return null;
        },
        fetchWidgetSettings: async () => {
            await Promise.resolve();
            return null;
        },
        iconURL: () => null,
        id: "G1",
        invites: {
            fetch: async () => {
                await Promise.resolve();
                return null;
            },
        },
        memberCount: 100,
        members: {
            fetch: async () => {
                await Promise.resolve();
                return null;
            },
        },
        mfaLevel: 0,
        name: "Test",
        ownerId: "O1",
        preferredLocale: "en-US",
        premiumSubscriptionCount: 0,
        premiumTier: 0,
        publicUpdatesChannelId: null,
        roles: {
            cache: empty,
            fetch: async () => {
                await Promise.resolve();
                return null;
            },
        },
        rulesChannelId: null,
        safetyAlertsChannelId: null,
        scheduledEvents: {
            fetch: async () => {
                await Promise.resolve();
                return null;
            },
        },
        splashURL: () => null,
        stickers: {
            fetch: async () => {
                await Promise.resolve();
                return null;
            },
        },
        systemChannelFlags: { bitfield: 0n },
        systemChannelId: null,
        vanityURLCode: null,
        verificationLevel: 0,
    };
};

const stubBridge = function stubBridge(): any {
    const guild = stubGuild();
    return {
        getGuild: async () => {
            await Promise.resolve();
            return guild;
        },
    };
};

describe("extractFullState", () => {
    it("defaults to DEFAULT_SECTIONS when sections opt omitted", async () => {
        const dump = await extractFullState(stubBridge());
        expect(dump.sectionsIncluded.sort()).toEqual([...DEFAULT_SECTIONS].sort());
    });

    it("'all' includes opt-in sections (bans, auditLog, members)", async () => {
        const dump = await extractFullState(stubBridge(), { sections: ["all"] });
        expect(dump.sectionsIncluded.sort()).toEqual([...ALL_SECTIONS].sort());
    });

    it("specific sections list narrows output", async () => {
        const dump = await extractFullState(stubBridge(), { sections: ["guild", "roles"] });
        expect(dump.sectionsIncluded.sort()).toEqual(["guild", "roles"]);
        expect(dump.channels).toBeUndefined();
    });

    it("emits extractedAt + guildId + maskSecrets in envelope", async () => {
        const dump = await extractFullState(stubBridge(), { maskSecrets: false });
        expect(typeof dump.extractedAt).toBe("string");
        expect(dump.guildId).toBe("G1");
        expect(dump.maskSecrets).toBe(false);
    });

    it("maskSecrets defaults to true", async () => {
        const dump = await extractFullState(stubBridge());
        expect(dump.maskSecrets).toBe(true);
    });

    it("guild section emits id + name + features array", async () => {
        const dump = await extractFullState(stubBridge(), { sections: ["guild"] });
        expect(dump.guild.id).toBe("G1");
        expect(dump.guild.name).toBe("Test");
        expect(Array.isArray(dump.guild.features)).toBe(true);
    });

    it("optional discord.js APIs returning null don't throw", async () => {
        const dump = await extractFullState(stubBridge(), { sections: ["all"] });
        expect(dump.webhooks).toEqual([]);
        expect(dump.invites).toEqual([]);
        expect(dump.emojis).toEqual([]);
        expect(dump.bans).toEqual([]);
        expect(dump.members).toEqual([]);
        expect(dump.auditLog).toEqual([]);
        expect(dump.onboarding).toBeNull();
    });
});
