import type { Guild } from "discord.js";
import { ALL_SECTIONS, DEFAULT_SECTIONS, extractFullState } from "../extractors/guild.extractor.ts";
import type { Bridge } from "../../core/types/bridge.types.ts";
import { describe, expect, it } from "vitest";

const AFK_TIMEOUT = 300;
const MEMBER_COUNT = 100;

const nothing = async () => {
    await Promise.resolve();
    return null;
};

const fetcher = () => ({ fetch: nothing });
const noImage = () => null;

const stubSettings = {
    afkChannelId: null,
    afkTimeout: AFK_TIMEOUT,
    approximateMemberCount: null,
    approximatePresenceCount: null,
    createdAt: new Date(0),
    defaultMessageNotifications: 0,
    description: null,
    explicitContentFilter: 0,
    features: [],
    id: "G1",
    memberCount: MEMBER_COUNT,
    mfaLevel: 0,
    name: "Test",
    ownerId: "O1",
    preferredLocale: "en-US",
    premiumSubscriptionCount: 0,
    premiumTier: 0,
    publicUpdatesChannelId: null,
    rulesChannelId: null,
    safetyAlertsChannelId: null,
    systemChannelFlags: { bitfield: BigInt(0) },
    systemChannelId: null,
    vanityURLCode: null,
    verificationLevel: 0,
};

const stubImages = { bannerURL: noImage, discoverySplashURL: noImage, iconURL: noImage, splashURL: noImage };

const stubGuild = function stubGuild(): Guild {
    const empty = { values: () => [].values() };
    const stub = {
        ...stubSettings,
        autoModerationRules: fetcher(),
        bans: fetcher(),
        channels: { cache: empty, fetch: nothing, fetchActiveThreads: async () => ({ threads: new Map() }) },
        emojis: fetcher(),
        invites: fetcher(),
        members: fetcher(),
        roles: { cache: empty, fetch: nothing },
        scheduledEvents: fetcher(),
        stickers: fetcher(),
        fetchAuditLogs: nothing,
        fetchIntegrations: nothing,
        fetchOnboarding: nothing,
        fetchWebhooks: nothing,
        fetchWelcomeScreen: nothing,
        fetchWidgetSettings: nothing,
        ...stubImages,
    };
    return stub as unknown as Guild;
};

const stubBridge = function stubBridge(): Bridge {
    const guild = stubGuild();
    const stub = { getGuild: async () => guild };
    return stub as unknown as Bridge;
};

describe("extractFullState sections", () => {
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

    it("guild section emits id + name + features array", async () => {
        const dump = await extractFullState(stubBridge(), { sections: ["guild"] });
        expect(dump.guild?.id).toBe("G1");
        expect(dump.guild?.name).toBe("Test");
        expect(Array.isArray(dump.guild?.features)).toBe(true);
    });
});

describe("extractFullState envelope", () => {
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
