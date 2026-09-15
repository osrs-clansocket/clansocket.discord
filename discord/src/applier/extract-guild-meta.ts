async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
    try {
        return await fn();
    } catch {
        return fallback;
    }
}

export async function extractGuildMeta(guild: any): Promise<any> {
    return {
        id: guild.id,
        name: guild.name,
        description: guild.description ?? null,
        ownerId: guild.ownerId,
        memberCount: guild.memberCount ?? null,
        approximateMemberCount: guild.approximateMemberCount ?? null,
        approximatePresenceCount: guild.approximatePresenceCount ?? null,
        preferredLocale: guild.preferredLocale ?? null,
        premiumTier: guild.premiumTier ?? null,
        premiumSubscriptionCount: guild.premiumSubscriptionCount ?? null,
        vanityUrlCode: guild.vanityURLCode ?? null,
        features: Array.isArray(guild.features) ? [...guild.features] : [],
        verificationLevel: guild.verificationLevel,
        explicitContentFilter: guild.explicitContentFilter,
        defaultMessageNotifications: guild.defaultMessageNotifications,
        mfaLevel: guild.mfaLevel ?? null,
        afkChannelId: guild.afkChannelId ?? null,
        afkTimeout: guild.afkTimeout ?? null,
        systemChannelId: guild.systemChannelId ?? null,
        systemChannelFlags: guild.systemChannelFlags?.bitfield?.toString() ?? null,
        rulesChannelId: guild.rulesChannelId ?? null,
        publicUpdatesChannelId: guild.publicUpdatesChannelId ?? null,
        safetyAlertsChannelId: guild.safetyAlertsChannelId ?? null,
        iconUrl: guild.iconURL({ size: 1024 }) ?? null,
        bannerUrl: guild.bannerURL({ size: 1024 }) ?? null,
        splashUrl: guild.splashURL({ size: 1024 }) ?? null,
        discoverySplashUrl: guild.discoverySplashURL?.({ size: 1024 }) ?? null,
        createdAt: guild.createdAt?.toISOString?.() ?? null,
    };
}

export async function extractOnboarding(guild: any): Promise<any | null> {
    const onboarding = await safe(() => guild.fetchOnboarding(), null);
    if (!onboarding) return null;
    return {
        enabled: onboarding.enabled ?? false,
        mode: onboarding.mode ?? null,
        defaultChannelIds: onboarding.defaultChannelIds ? [...onboarding.defaultChannelIds] : [],
        prompts: Array.isArray(onboarding.prompts)
            ? onboarding.prompts.map((p: any) => ({
                  id: p.id,
                  title: p.title,
                  type: p.type,
                  singleSelect: p.singleSelect ?? null,
                  required: p.required ?? null,
                  inOnboarding: p.inOnboarding ?? null,
                  options: (p.options ?? []).map((o: any) => ({
                      id: o.id,
                      title: o.title,
                      description: o.description ?? null,
                      channelIds: o.channelIds ? [...o.channelIds] : [],
                      roleIds: o.roleIds ? [...o.roleIds] : [],
                      emoji: o.emoji ? { id: o.emoji.id, name: o.emoji.name, animated: o.emoji.animated } : null,
                  })),
              }))
            : [],
    };
}

export async function extractWelcomeScreen(guild: any): Promise<any | null> {
    const ws = await safe(() => guild.fetchWelcomeScreen(), null);
    if (!ws) return null;
    return {
        enabled: ws.enabled ?? false,
        description: ws.description ?? null,
        welcomeChannels:
            ws.welcomeChannels?.map((c: any) => ({
                channelId: c.channelId ?? c.channel?.id,
                description: c.description ?? null,
                emoji: c.emoji ? { id: c.emoji.id, name: c.emoji.name } : null,
            })) ?? [],
    };
}

export async function extractWidget(guild: any): Promise<any | null> {
    const widget = await safe(() => guild.fetchWidgetSettings(), null);
    if (!widget) return null;
    return { enabled: widget.enabled ?? false, channelId: widget.channelId ?? null };
}
