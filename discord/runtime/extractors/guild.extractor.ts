import type { Guild } from "discord.js";
import { extractGuildMeta, extractOnboarding, extractWelcomeScreen, extractWidget } from "./setting.extractor.ts";
import { extractRolesDetailed } from "../../core/extractors/role.extractor.ts";
import { extractCategories, extractChannels, extractThreads, extractWebhooksDetailed } from "./channel.extractor.ts";
import {
    extractInvites,
    extractEmojis,
    extractStickers,
    extractSoundboardSounds,
    extractScheduledEvents,
} from "./community.extractor.ts";
import {
    extractAutomodRules,
    extractBans,
    extractAuditLog,
    extractIntegrations,
    extractMembers,
} from "./moderation.extractor.ts";
import type { Bridge } from "../../core/types/bridge.types.ts";
import type { ExtractOptions } from "../../core/types/guild.types.ts";

const DEFAULT_MAX_BANS = 1000;
const DEFAULT_MAX_AUDIT = 200;
const DEFAULT_MAX_MEMBERS = 1000;

export const DEFAULT_SECTIONS = [
    "guild",
    "roles",
    "categories",
    "channels",
    "threads",
    "webhooks",
    "invites",
    "emojis",
    "stickers",
    "sounds",
    "events",
    "automod",
    "integrations",
    "onboarding",
    "welcomeScreen",
    "widget",
];

const OPT_IN_SECTIONS = ["bans", "auditLog", "members"];
export const ALL_SECTIONS = [...DEFAULT_SECTIONS, ...OPT_IN_SECTIONS];

function resolveSections(opts: ExtractOptions): Set<string> {
    if (!opts.sections || opts.sections.length === 0) {
        return new Set(DEFAULT_SECTIONS);
    }
    if (opts.sections.includes("all")) {
        return new Set(ALL_SECTIONS);
    }
    return new Set(opts.sections);
}

type Rows<F extends (...args: never[]) => unknown> = Awaited<ReturnType<F>>;

export interface CaptureSections {
    guild?: Rows<typeof extractGuildMeta>;
    roles?: Rows<typeof extractRolesDetailed>;
    categories?: Rows<typeof extractCategories>;
    channels?: Rows<typeof extractChannels>;
    threads?: Rows<typeof extractThreads>;
    webhooks?: Rows<typeof extractWebhooksDetailed>;
    invites?: Rows<typeof extractInvites>;
    emojis?: Rows<typeof extractEmojis>;
    stickers?: Rows<typeof extractStickers>;
    sounds?: Rows<typeof extractSoundboardSounds>;
    events?: Rows<typeof extractScheduledEvents>;
    automod?: Rows<typeof extractAutomodRules>;
    integrations?: Rows<typeof extractIntegrations>;
    onboarding?: Rows<typeof extractOnboarding>;
    welcomeScreen?: Rows<typeof extractWelcomeScreen>;
    widget?: Rows<typeof extractWidget>;
    bans?: Rows<typeof extractBans>;
    auditLog?: Rows<typeof extractAuditLog>;
    members?: Rows<typeof extractMembers>;
}

export interface CaptureState extends CaptureSections {
    extractedAt: string;
    guildId: string;
    sectionsIncluded: string[];
    maskSecrets: boolean;
    unread: Record<string, string>;
}

type Runner = (g: Guild) => Promise<CaptureSections>;

function settingRunners(): Record<string, Runner> {
    return {
        guild: async (g) => ({ guild: await extractGuildMeta(g) }),
        onboarding: async (g) => ({ onboarding: await extractOnboarding(g) }),
        welcomeScreen: async (g) => ({ welcomeScreen: await extractWelcomeScreen(g) }),
        widget: async (g) => ({ widget: await extractWidget(g) }),
    };
}

function structureRunners(opts: ExtractOptions): Record<string, Runner> {
    return {
        roles: async (g) => ({ roles: extractRolesDetailed(g) }),
        categories: async (g) => ({ categories: extractCategories(g) }),
        channels: async (g) => ({ channels: extractChannels(g) }),
        threads: async (g) => ({ threads: await extractThreads(g) }),
        webhooks: async (g) => ({ webhooks: await extractWebhooksDetailed(g, opts.maskSecrets ?? true) }),
    };
}

function communityRunners(): Record<string, Runner> {
    return {
        invites: async (g) => ({ invites: await extractInvites(g) }),
        emojis: async (g) => ({ emojis: await extractEmojis(g) }),
        stickers: async (g) => ({ stickers: await extractStickers(g) }),
        sounds: async (g) => ({ sounds: await extractSoundboardSounds(g) }),
        events: async (g) => ({ events: await extractScheduledEvents(g) }),
    };
}

function moderationRunners(opts: ExtractOptions): Record<string, Runner> {
    return {
        automod: async (g) => ({ automod: await extractAutomodRules(g) }),
        integrations: async (g) => ({ integrations: await extractIntegrations(g) }),
        bans: async (g) => ({ bans: await extractBans(g, opts.maxBans ?? DEFAULT_MAX_BANS) }),
        auditLog: async (g) => ({ auditLog: await extractAuditLog(g, opts.maxAuditEntries ?? DEFAULT_MAX_AUDIT) }),
        members: async (g) => ({ members: await extractMembers(g, opts.maxMembers ?? DEFAULT_MAX_MEMBERS) }),
    };
}

function runnersOf(opts: ExtractOptions): Record<string, Runner> {
    return {
        ...settingRunners(),
        ...structureRunners(opts),
        ...communityRunners(),
        ...moderationRunners(opts),
    };
}

async function ensurePopulated(guild: Guild): Promise<void> {
    await guild.channels.fetch(undefined, { force: true });
    await guild.roles.fetch(undefined, { force: true });
}

async function runSection(name: string, read: () => Promise<CaptureSections>, out: CaptureState): Promise<void> {
    try {
        Object.assign(out, await read());
    } catch (error) {
        out.unread[name] = error instanceof Error ? error.message : String(error);
    }
}

export async function extractFullState(bridge: Bridge, opts: ExtractOptions = {}): Promise<CaptureState> {
    const guild = await bridge.getGuild();
    await ensurePopulated(guild);
    const wanted = resolveSections(opts);
    const runners = runnersOf(opts);
    const out: CaptureState = {
        extractedAt: new Date().toISOString(),
        guildId: guild.id,
        sectionsIncluded: [...wanted],
        maskSecrets: opts.maskSecrets ?? true,
        unread: {},
    };
    for (const name of ALL_SECTIONS) {
        const run = runners[name];
        if (run && wanted.has(name)) {
            await runSection(name, async () => run(guild), out);
        }
    }
    return out;
}
