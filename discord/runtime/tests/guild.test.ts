import type { Guild } from "discord.js";
import { ALL_SECTIONS, DEFAULT_SECTIONS, extractFullState } from "../extractors/guild.extractor.ts";
import { fetchCurrentState } from "../readers/guild.reader.ts";
import type { Bridge } from "../../core/types/bridge.types.ts";
import { describe, expect, it } from "vitest";

const AFK_TIMEOUT = 300;
const MEMBER_COUNT = 100;
const UNKNOWN_WELCOME_SCREEN = 10_069;

const nothing = async () => {
    await Promise.resolve();
    return null;
};

const noRows = async () => Promise.resolve(new Map());
const fetcher = () => ({ fetch: noRows });

const stubAnswers = {
    fetchAuditLogs: async () => Promise.resolve({ entries: new Map() }),
    fetchIntegrations: noRows,
    fetchOnboarding: async () => Promise.resolve({ defaultChannels: new Map(), enabled: false, mode: 0, prompts: [] }),
    fetchWebhooks: noRows,
    fetchWelcomeScreen: async () => Promise.resolve({ description: null, enabled: false, welcomeChannels: [] }),
    fetchWidgetSettings: async () => Promise.resolve({ channel: null, enabled: false }),
};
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
        soundboardSounds: fetcher(),
        stickers: fetcher(),
        ...stubAnswers,
        ...stubImages,
    };
    return stub as unknown as Guild;
};

const stubBridge = function stubBridge(): Bridge {
    const guild = stubGuild();
    const stub = { getGuild: async () => guild };
    return stub as unknown as Bridge;
};

const refused = async () => Promise.reject(new Error("refused"));

const bridgeOver = (changes: object) =>
    ({ getGuild: async () => Promise.resolve({ ...stubGuild(), ...changes }) }) as unknown as Bridge;

const noneHeld = () => ({ cache: { values: () => [].values() }, fetch: nothing });

describe("a server that cannot be read", () => {
    it("gives no state to compare while its webhooks are refused", async () => {
        await expect(fetchCurrentState(bridgeOver({ fetchWebhooks: refused }))).rejects.toThrow("refused");
        expect((await fetchCurrentState(stubBridge())).webhooks).toEqual([]);
    });

    it("gives no snapshot while its channels or its roles are refused", async () => {
        const channels = { ...noneHeld(), fetch: refused };
        await expect(extractFullState(bridgeOver({ channels }))).rejects.toThrow("refused");
        await expect(extractFullState(bridgeOver({ roles: channels }))).rejects.toThrow("refused");
    });
});

describe("a snapshot with a section that cannot be read", () => {
    it("names each section Discord refused and keeps the others", async () => {
        const changes = { fetchWebhooks: refused, invites: { fetch: refused } };
        const dump = await extractFullState(bridgeOver(changes), { sections: ["all"] });
        expect(dump.unread).toEqual({ invites: "refused", webhooks: "refused" });
        expect(dump.webhooks).toBeUndefined();
        expect(dump.emojis).toEqual([]);
    });

    it("reads a welcome screen Discord does not know as none", async () => {
        const gone = Object.assign(new Error("Unknown"), { code: UNKNOWN_WELCOME_SCREEN });
        const changes = { fetchWelcomeScreen: async () => Promise.reject(gone) };
        const dump = await extractFullState(bridgeOver(changes), { sections: ["welcomeScreen"] });
        expect(dump.welcomeScreen).toBeNull();
        expect(dump.unread).toEqual({});
    });
});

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

    it("a server that holds nothing gives empty sections and none unread", async () => {
        const dump = await extractFullState(stubBridge(), { sections: ["all"] });
        expect(dump.unread).toEqual({});
        expect(dump.webhooks).toEqual([]);
        expect(dump.invites).toEqual([]);
        expect(dump.emojis).toEqual([]);
        expect(dump.bans).toEqual([]);
        expect(dump.members).toEqual([]);
        expect(dump.auditLog).toEqual([]);
        expect(dump.onboarding).toMatchObject({ enabled: false, prompts: [] });
    });
});
