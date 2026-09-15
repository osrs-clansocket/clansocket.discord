import { describe, expect, it } from "vitest";
import { extractFullState, DEFAULT_SECTIONS, ALL_SECTIONS } from "../../src/applier/state-extractor.ts";

function stubGuild(): any {
    const empty = { values: () => [].values() };
    return {
        id: "G1",
        name: "Test",
        description: null,
        ownerId: "O1",
        memberCount: 100,
        approximateMemberCount: null,
        approximatePresenceCount: null,
        preferredLocale: "en-US",
        premiumTier: 0,
        premiumSubscriptionCount: 0,
        vanityURLCode: null,
        features: [],
        verificationLevel: 0,
        explicitContentFilter: 0,
        defaultMessageNotifications: 0,
        mfaLevel: 0,
        afkChannelId: null,
        afkTimeout: 300,
        systemChannelId: null,
        systemChannelFlags: { bitfield: 0n },
        rulesChannelId: null,
        publicUpdatesChannelId: null,
        safetyAlertsChannelId: null,
        iconURL: () => null,
        bannerURL: () => null,
        splashURL: () => null,
        discoverySplashURL: () => null,
        createdAt: new Date(0),
        channels: { cache: empty, fetch: async () => null, fetchActiveThreads: async () => ({ threads: new Map() }) },
        roles: { cache: empty, fetch: async () => null },
        emojis: { fetch: async () => null },
        stickers: { fetch: async () => null },
        invites: { fetch: async () => null },
        scheduledEvents: { fetch: async () => null },
        autoModerationRules: { fetch: async () => null },
        bans: { fetch: async () => null },
        members: { fetch: async () => null },
        fetchOnboarding: async () => null,
        fetchWebhooks: async () => null,
        fetchWelcomeScreen: async () => null,
        fetchWidgetSettings: async () => null,
        fetchIntegrations: async () => null,
        fetchAuditLogs: async () => null,
    };
}

function stubBridge(): any {
    const guild = stubGuild();
    return { getGuild: async () => guild };
}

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
