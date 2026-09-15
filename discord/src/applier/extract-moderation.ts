async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
    try {
        return await fn();
    } catch {
        return fallback;
    }
}

export async function extractAutomodRules(guild: any): Promise<any[]> {
    const rules = await safe(() => guild.autoModerationRules.fetch(), null);
    if (!rules) return [];
    return [...rules.values()].map((r: any) => ({
        id: r.id,
        name: r.name,
        creatorId: r.creatorId,
        eventType: r.eventType,
        triggerType: r.triggerType,
        triggerMetadata: r.triggerMetadata ?? null,
        actions: r.actions ?? [],
        enabled: r.enabled ?? false,
        exemptRoles: r.exemptRoles?.cache ? [...r.exemptRoles.cache.keys()] : [],
        exemptChannels: r.exemptChannels?.cache ? [...r.exemptChannels.cache.keys()] : [],
    }));
}

export async function extractBans(guild: any, max: number): Promise<any[]> {
    const out: any[] = [];
    let after: string | undefined;
    const pageSize = 1000;
    while (out.length < max) {
        const limit = Math.min(pageSize, max - out.length);
        const page = await safe(() => guild.bans.fetch({ limit, after, cache: false }), null);
        if (!page || page.size === 0) break;
        for (const b of page.values()) {
            out.push({
                userId: b.user.id,
                userTag: b.user.tag ?? null,
                reason: b.reason ?? null,
            });
        }
        const last = [...page.values()].at(-1) as any;
        after = last?.user?.id;
        if (page.size < limit) break;
    }
    return out;
}

export async function extractAuditLog(guild: any, max: number): Promise<any[]> {
    const out: any[] = [];
    let before: string | undefined;
    const pageSize = 100;
    while (out.length < max) {
        const limit = Math.min(pageSize, max - out.length);
        const page = await safe(() => guild.fetchAuditLogs({ limit, before }), null);
        if (!page || page.entries.size === 0) break;
        for (const e of page.entries.values()) {
            out.push({
                id: e.id,
                actionType: e.action,
                executorId: e.executorId ?? null,
                targetId: e.targetId ?? null,
                reason: e.reason ?? null,
                changes: e.changes ?? null,
                createdAt: e.createdAt?.toISOString?.() ?? null,
            });
        }
        before = [...page.entries.values()].at(-1)?.id;
        if (page.entries.size < limit) break;
    }
    return out;
}

export async function extractIntegrations(guild: any): Promise<any[]> {
    const integrations = await safe(() => guild.fetchIntegrations(), null);
    if (!integrations) return [];
    return [...integrations.values()].map((i: any) => ({
        id: i.id,
        name: i.name,
        type: i.type,
        enabled: i.enabled,
        accountId: i.account?.id ?? null,
        accountName: i.account?.name ?? null,
        applicationId: i.application?.id ?? null,
        applicationName: i.application?.name ?? null,
        roleId: i.roleId ?? null,
        subscriberCount: i.subscriberCount ?? null,
    }));
}

export async function extractMembers(guild: any, max: number): Promise<any[]> {
    const members = await safe(() => guild.members.fetch({ limit: Math.min(max, 1000) }), null);
    if (!members) return [];
    return [...members.values()].slice(0, max).map((m: any) => ({
        userId: m.user.id,
        userTag: m.user.tag ?? null,
        nickname: m.nickname ?? null,
        roleIds: m.roles?.cache ? [...m.roles.cache.keys()] : [],
        joinedAt: m.joinedAt?.toISOString?.() ?? null,
        premiumSince: m.premiumSince?.toISOString?.() ?? null,
        pending: m.pending ?? false,
    }));
}
