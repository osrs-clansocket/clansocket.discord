import type { ConfigCategory, ConfigChannel, GuildConfig } from "../types/preset.types.ts";

export function collectCategoryHintMap(config: GuildConfig | null | undefined): Map<string, ConfigCategory> {
    const out = new Map<string, ConfigCategory>();
    for (const c of config?.categories ?? []) {
        if (c.id) {
            out.set(c.id, c);
        }
    }
    return out;
}

export function collectChannelHintMap(config: GuildConfig | null | undefined): Map<string, ConfigChannel> {
    const out = new Map<string, ConfigChannel>();
    if (!config?.categories) {
        return out;
    }
    const channels = [...config.categories.flatMap((cat) => cat.channels ?? []), ...(config.rootChannels ?? [])];
    for (const ch of channels) {
        if (ch.id) {
            out.set(ch.id, ch);
        }
    }
    return out;
}
