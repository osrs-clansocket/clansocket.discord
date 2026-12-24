import type { AutoModerationRule, Guild, GuildAuditLogsEntry, GuildMember, Integration } from "discord.js";
import { safe } from "../adapters/bridge.adapter.ts";

const BAN_PAGE = 1000;
const AUDIT_PAGE = 100;
const MEMBER_PAGE = 1000;

function projectRule(r: AutoModerationRule) {
    return {
        id: r.id,
        name: r.name,
        creatorId: r.creatorId,
        eventType: r.eventType,
        triggerType: r.triggerType,
        triggerMetadata: r.triggerMetadata ?? null,
        actions: r.actions ?? [],
        enabled: r.enabled ?? false,
        exemptRoles: [...r.exemptRoles.keys()],
        exemptChannels: [...r.exemptChannels.keys()],
    };
}

export async function extractAutomodRules(guild: Guild) {
    const rules = await safe(() => guild.autoModerationRules.fetch(), null);
    return [...(rules?.values() ?? [])].map(projectRule);
}

interface BanRow {
    userId: string;
    userTag: string | null;
    reason: string | null;
}

export async function extractBans(guild: Guild, max: number): Promise<BanRow[]> {
    const out: BanRow[] = [];
    let after: string | undefined;
    while (out.length < max) {
        const limit = Math.min(BAN_PAGE, max - out.length);
        const page = await safe(() => guild.bans.fetch({ limit, ...(after ? { after } : {}), cache: false }), null);
        const bans = [...(page?.values() ?? [])];
        out.push(...bans.map((b) => ({ userId: b.user.id, userTag: b.user.tag ?? null, reason: b.reason ?? null })));
        after = bans.at(-1)?.user.id;
        if (bans.length < limit) {
            break;
        }
    }
    return out;
}

function projectAuditEntry(e: GuildAuditLogsEntry) {
    return {
        id: e.id,
        actionType: e.action,
        executorId: e.executorId ?? null,
        targetId: e.targetId ?? null,
        reason: e.reason ?? null,
        changes: e.changes ?? null,
        createdAt: e.createdAt.toISOString(),
    };
}

export async function extractAuditLog(guild: Guild, max: number) {
    const out: ReturnType<typeof projectAuditEntry>[] = [];
    let before: string | undefined;
    while (out.length < max) {
        const limit = Math.min(AUDIT_PAGE, max - out.length);
        const page = await safe(() => guild.fetchAuditLogs({ limit, ...(before ? { before } : {}) }), null);
        const entries = [...(page?.entries.values() ?? [])];
        out.push(...entries.map(projectAuditEntry));
        before = entries.at(-1)?.id;
        if (entries.length < limit) {
            break;
        }
    }
    return out;
}

function accountOf(i: Integration) {
    return { accountId: i.account?.id ?? null, accountName: i.account?.name ?? null };
}

function projectIntegration(i: Integration) {
    return {
        id: i.id,
        name: i.name,
        type: i.type,
        enabled: i.enabled,
        ...accountOf(i),
        applicationId: i.application?.id ?? null,
        applicationName: i.application?.name ?? null,
        roleId: i.role?.id ?? null,
        subscriberCount: i.subscriberCount ?? null,
    };
}

export async function extractIntegrations(guild: Guild) {
    const integrations = await safe(() => guild.fetchIntegrations(), null);
    return [...(integrations?.values() ?? [])].map(projectIntegration);
}

function projectMember(m: GuildMember) {
    return {
        userId: m.user.id,
        userTag: m.user.tag ?? null,
        nickname: m.nickname ?? null,
        roleIds: [...m.roles.cache.keys()],
        joinedAt: m.joinedAt?.toISOString() ?? null,
        premiumSince: m.premiumSince?.toISOString() ?? null,
        pending: m.pending ?? false,
    };
}

export async function extractMembers(guild: Guild, max: number) {
    const members = await safe(() => guild.members.fetch({ limit: Math.min(max, MEMBER_PAGE) }), null);
    return [...(members?.values() ?? [])].slice(0, max).map(projectMember);
}
