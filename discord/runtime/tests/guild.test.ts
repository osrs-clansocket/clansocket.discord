import type { EventEmitter } from "node:events";
import { Client, Collection, GatewayIntentBits, type Guild, type GuildMember } from "discord.js";
import recorded from "../../core/fixtures/guild.fixture.json" with { type: "json" };
import { ALL_SECTIONS, DEFAULT_SECTIONS, extractFullState } from "../extractors/guild.extractor.ts";
import { fetchCurrentState, fetchPlacedChannel, fetchRole, fetchTextChannel, fetchThread } from "../readers/guild.reader.ts";
import type { Bridge } from "../../core/types/bridge.types.ts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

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

const ANSWERS: Record<string, unknown> = recorded.answers;
const HOME = `/guilds/${recorded.guild}`;
const REQUEST_MEMBERS = 8;

const answered = async (address: string) => {
    const path = new URL(address).pathname.replace("/api/v10", "");
    const body = ANSWERS[path];
    const [text, status] = body ? [body, 200] : [{ code: 0, message: `${path} is not recorded` }, 404];
    return Promise.resolve(Response.json(text, { status }));
};

function planted(manager: unknown) {
    const told = manager as EventEmitter;
    const tell = (t: string, d: object) => told.emit("dispatch", { data: { op: 0, s: 1, t, d }, shardId: 0 });
    const ready = { v: 10, user: recorded.bot, guilds: [{ id: recorded.guild, unavailable: true }] };
    const members = recorded.answers["/guilds/100000000000000001/members"];
    return {
        spawn: nothing,
        destroy: nothing,
        fetchStatus: async () => Promise.resolve(new Collection()),
        connect: async () => {
            told.emit("ready", { data: ready, shardId: 0 });
            tell("READY", { ...ready, session_id: "planted", application: { id: recorded.bot.id, flags: 0 } });
            const channels = [...recorded.answers["/guilds/100000000000000001/channels"]].reverse();
            const { member_count: count } = recorded;
            const { approximate_member_count: _a, approximate_presence_count: _b, ...server } =
                recorded.answers["/guilds/100000000000000001"];
            tell("GUILD_CREATE", { ...server, channels, threads: [], members: members.slice(0, 1), member_count: count });
            return Promise.resolve();
        },
        send: async (_shard: number, asked: { op: number; d: { nonce?: string } }) => {
            expect(asked.op).toBe(REQUEST_MEMBERS);
            const chunk = { guild_id: recorded.guild, members, chunk_index: 0, chunk_count: 1, nonce: asked.d.nonce };
            setImmediate(() => tell("GUILD_MEMBERS_CHUNK", chunk));
            return Promise.resolve();
        },
    };
}

const clientOver = () =>
    new Client({
        intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
        rest: { makeRequest: answered as never },
        ws: { buildStrategy: planted as never },
    });

const overGuild = (guild: Guild) => ({ getGuild: async () => Promise.resolve(guild) }) as unknown as Bridge;
const byId = (rows: { id: string }[] = []) => [...rows].sort((a, b) => a.id.localeCompare(b.id));
const rowsOf = (members: Collection<string, GuildMember>) =>
    [...members.values()].map((m) => [m.id, m.nickname, m.joinedTimestamp, m.pending, [...m.roles.cache.keys()]]);

describe("a recorded server read over a login and over plain requests", () => {
    const clients = { live: clientOver(), plain: clientOver() };
    let live: Guild;
    let plain: Guild;

    beforeAll(async () => {
        const ready = new Promise((resolve) => clients.live.once("clientReady", resolve));
        await Promise.all([ready, clients.live.login("planted")]);
        live = await clients.live.guilds.fetch(recorded.guild);
        clients.plain.rest.setToken("planted");
        plain = await clients.plain.guilds.fetch(recorded.guild);
    });
    afterAll(async () => clients.live.destroy());

    it("gives one state to compare and one snapshot, the member counts apart", async () => {
        const [here, there] = [await fetchCurrentState(overGuild(live)), await fetchCurrentState(overGuild(plain))];
        expect(here.channels).toHaveLength(3);
        const sorted = (state: typeof here) => ({ ...state, channels: byId(state.channels), roles: byId(state.roles) });
        expect(sorted(there)).toEqual(sorted(here));
        const sections = ALL_SECTIONS.filter((name) => name !== "members");
        const read = async (guild: Guild) => {
            const { extractedAt: _at, guild: meta, ...rest } = await extractFullState(overGuild(guild), { sections });
            const { memberCount, approximateMemberCount, approximatePresenceCount: _p, ...settings } = { ...meta };
            const rows = { channels: byId(rest.channels), roles: byId(rest.roles) };
            return { state: { ...rest, ...rows, settings }, memberCount, approximateMemberCount };
        };
        const [first, second] = [await read(live), await read(plain)];
        expect(first.state.unread).toEqual({});
        expect(second.state).toEqual(first.state);
        expect([first.memberCount, first.approximateMemberCount]).toEqual([recorded.member_count, null]);
        expect(second.memberCount).toBeUndefined();
        expect(second.approximateMemberCount).toBe(recorded.member_count);
    });

    it("gives the same members, the same count for a role and the same single things", async () => {
        const members = await live.members.fetch();
        expect(rowsOf(await plain.members.list({ limit: 1000 }))).toEqual(rowsOf(members));
        const counts = await plain.roles.fetchMemberCounts();
        const role = await fetchRole(live, "100000000000000101");
        expect(counts.get(role.id)).toBe(role.members.size);
        const fresh = await clients.plain.guilds.fetch({ guild: recorded.guild, force: true, cache: false });
        for (const guild of [live, fresh]) {
            const channel = await fetchTextChannel(guild, "100000000000000201");
            const page = await channel.messages.fetch({ limit: 100 });
            expect([...page.values()].map((m) => m.content)).toEqual(["second", "first"]);
            expect((await fetchPlacedChannel(guild, channel.id)).parentId).toBe("100000000000000200");
            expect((await fetchThread(guild, "100000000000000501")).name).toBe("open-thread");
            expect((await fetchRole(guild, role.id)).name).toBe("Leader");
            expect((await guild.members.fetch("100000000000000901")).nickname).toBe("Chief");
        }
        expect((await answered(`https://discord.com/api/v10${HOME}/absent`)).status).toBe(404);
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
