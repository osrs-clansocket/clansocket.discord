import { extractGuildMeta, extractOnboarding, extractWelcomeScreen, extractWidget } from "./extract-guild-meta.ts";
import { extractRolesDetailed } from "./extract-roles-perms.ts";
import { extractCategories, extractChannels, extractThreads, extractWebhooksDetailed } from "./extract-channels.ts";
import {
    extractInvites,
    extractEmojis,
    extractStickers,
    extractSoundboardSounds,
    extractScheduledEvents,
} from "./extract-community.ts";
import {
    extractAutomodRules,
    extractBans,
    extractAuditLog,
    extractIntegrations,
    extractMembers,
} from "./extract-moderation.ts";

import type { ExtractOptions } from "../types/preset-types.ts";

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
    if (!opts.sections || opts.sections.length === 0) return new Set(DEFAULT_SECTIONS);
    if (opts.sections.includes("all")) return new Set(ALL_SECTIONS);
    return new Set(opts.sections);
}

interface SectionRunner {
    name: string;
    run: (guild: any) => Promise<any>;
}

function buildRunners(opts: ExtractOptions): SectionRunner[] {
    return [
        { name: "guild", run: (g) => extractGuildMeta(g) },
        { name: "roles", run: (g) => Promise.resolve(extractRolesDetailed(g)) },
        { name: "categories", run: (g) => Promise.resolve(extractCategories(g)) },
        { name: "channels", run: (g) => Promise.resolve(extractChannels(g)) },
        { name: "threads", run: (g) => extractThreads(g) },
        { name: "webhooks", run: (g) => extractWebhooksDetailed(g, opts.maskSecrets ?? true) },
        { name: "invites", run: (g) => extractInvites(g) },
        { name: "emojis", run: (g) => extractEmojis(g) },
        { name: "stickers", run: (g) => extractStickers(g) },
        { name: "sounds", run: (g) => extractSoundboardSounds(g) },
        { name: "events", run: (g) => extractScheduledEvents(g) },
        { name: "automod", run: (g) => extractAutomodRules(g) },
        { name: "integrations", run: (g) => extractIntegrations(g) },
        { name: "onboarding", run: (g) => extractOnboarding(g) },
        { name: "welcomeScreen", run: (g) => extractWelcomeScreen(g) },
        { name: "widget", run: (g) => extractWidget(g) },
        { name: "bans", run: (g) => extractBans(g, opts.maxBans ?? 1000) },
        { name: "auditLog", run: (g) => extractAuditLog(g, opts.maxAuditEntries ?? 200) },
        { name: "members", run: (g) => extractMembers(g, opts.maxMembers ?? 1000) },
    ];
}

async function ensurePopulated(guild: any): Promise<void> {
    await guild.channels.fetch(undefined, { force: true }).catch(() => null);
    await guild.roles.fetch(undefined, { force: true }).catch(() => null);
}

export async function extractFullState(bridge: any, opts: ExtractOptions = {}): Promise<any> {
    const guild = await bridge.getGuild();
    await ensurePopulated(guild);
    const wanted = resolveSections(opts);
    const runners = buildRunners(opts).filter((r) => wanted.has(r.name));
    const out: Record<string, any> = {
        extractedAt: new Date().toISOString(),
        guildId: guild.id,
        sectionsIncluded: [...wanted],
        maskSecrets: opts.maskSecrets ?? true,
    };
    for (const runner of runners) {
        out[runner.name] = await runner.run(guild);
    }
    return out;
}
