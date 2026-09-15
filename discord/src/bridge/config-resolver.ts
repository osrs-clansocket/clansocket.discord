import { loadBrand } from "./brand-loader.ts";

const POSTURES = ["strict", "yolo"];
const PLACEHOLDER_TOKENS = ["replace-with-bot-token", ""];
const PLACEHOLDER_IDS = ["000000000000000000", ""];

function isPlaceholder(value: any, placeholders: string[]): boolean {
    if (value === undefined || value === null) return true;
    return placeholders.includes(String(value));
}

export function resolveConfig(input: Record<string, any> = {}) {
    const brandPath = input.brandConfigPath ?? process.env.BRAND_CONFIG_PATH ?? undefined;
    const config = {
        botToken: input.botToken ?? process.env.DISCORD_BOT_TOKEN ?? null,
        guildId: input.guildId ?? process.env.DISCORD_GUILD_ID ?? null,
        ownerUserId: input.ownerUserId ?? process.env.DISCORD_OWNER_USER_ID ?? null,
        auditChannelId: input.auditChannelId ?? process.env.DISCORD_AUDIT_CHANNEL_ID ?? null,
        posture: (input.posture ?? process.env.DESTRUCTIVE_POSTURE ?? "strict").toLowerCase(),
        logLevel: (input.logLevel ?? process.env.BRIDGE_LOG_LEVEL ?? "info").toLowerCase(),
        brand: input.brand ?? loadBrand({ path: brandPath }),
    };

    const missing = [];
    if (isPlaceholder(config.botToken, PLACEHOLDER_TOKENS)) missing.push("botToken (DISCORD_BOT_TOKEN)");
    if (isPlaceholder(config.guildId, PLACEHOLDER_IDS)) missing.push("guildId (DISCORD_GUILD_ID)");
    if (missing.length) {
        throw new Error(
            `createBridge: missing required config — ${missing.join(", ")}. Provide via factory args or env vars.`,
        );
    }

    if (!POSTURES.includes(config.posture)) {
        throw new Error(`createBridge: posture must be one of ${POSTURES.join("|")}, got "${config.posture}"`);
    }

    if (isPlaceholder(config.ownerUserId, PLACEHOLDER_IDS)) config.ownerUserId = null;
    if (isPlaceholder(config.auditChannelId, PLACEHOLDER_IDS)) config.auditChannelId = null;

    return Object.freeze(config);
}

export const VALID_POSTURES = POSTURES;
