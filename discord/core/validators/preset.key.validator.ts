import type {
    ConfigCategory,
    ConfigChannel,
    ConfigDelete,
    ConfigGuild,
    ConfigMessage,
    ConfigOnboarding,
    ConfigPermission,
    ConfigRole,
    ConfigWebhook,
    GuildConfig,
} from "../types/preset.types.ts";
import type { BrandAuthor, BrandConfig, BrandFooter } from "../types/brand.types.ts";
import type { ForumReaction, ForumTag } from "../types/guild.types.ts";

type KeysOf<T> = Readonly<Record<Extract<keyof T, string>, true>>;

const NOTE_PREFIX = "_";

const ENTITY = { id: true, ref: true, name: true, _external: true } as const;

const TOP: KeysOf<GuildConfig> = {
    mode: true,
    policy: true,
    brand: true,
    guild: true,
    roles: true,
    categories: true,
    rootChannels: true,
    permissions: true,
    messages: true,
    webhooks: true,
    delete: true,
    onboarding: true,
};

const GUILD: KeysOf<ConfigGuild> = {
    name: true,
    description: true,
    verification: true,
    filter: true,
    notifications: true,
    icon: true,
    banner: true,
    splash: true,
};

const ROLE: KeysOf<ConfigRole> = {
    ...ENTITY,
    color: true,
    perms: true,
    hoist: true,
    mentionable: true,
    position: true,
};

const CHANNEL: KeysOf<ConfigChannel> = {
    ...ENTITY,
    type: true,
    topic: true,
    slowmode: true,
    nsfw: true,
    position: true,
    tags: true,
    defaultReaction: true,
    defaultSort: true,
    defaultLayout: true,
    webhookExpected: true,
};

const CATEGORY: KeysOf<ConfigCategory> = { ...ENTITY, position: true, channels: true, intentionallyDivergent: true };

const PERMISSION: KeysOf<ConfigPermission> = { channel: true, role: true, allow: true, deny: true };

const MESSAGE: KeysOf<ConfigMessage> = {
    channel: true,
    content: true,
    embed: true,
    components: true,
    idempotencyKey: true,
};

const WEBHOOK: KeysOf<ConfigWebhook> = { ...ENTITY, channel: true };

const DELETE: KeysOf<ConfigDelete> = { channels: true, categories: true, roles: true };

const ONBOARDING: KeysOf<ConfigOnboarding> = {
    mode: true,
    enabled: true,
    prompts: true,
    defaultChannels: true,
    defaultChannelIds: true,
};

const TAG: KeysOf<ForumTag> = { id: true, name: true, emoji: true, moderated: true };

const REACTION: KeysOf<ForumReaction> = { id: true, name: true };

const BRAND: KeysOf<BrandConfig> = { name: true, colors: true, footer: true, author: true, thumbnailUrl: true };

const FOOTER: KeysOf<BrandFooter> = { text: true, iconUrl: true };

const AUTHOR: KeysOf<BrandAuthor> = { name: true, iconUrl: true, url: true };

function refuseUnknown(held: unknown, known: object, path: string, errors: string[]): void {
    if (!held || typeof held !== "object" || Array.isArray(held)) {
        return;
    }
    for (const key of Object.keys(held)) {
        if (!key.startsWith(NOTE_PREFIX) && !Object.hasOwn(known, key)) {
            errors.push(`${path}${key} is not a known key (allowed: ${Object.keys(known).join(", ")})`);
        }
    }
}

function refuseUnknownIn(rows: unknown, known: object, path: string, errors: string[]): void {
    if (!Array.isArray(rows)) {
        return;
    }
    for (const [i, row] of rows.entries()) {
        refuseUnknown(row, known, `${path}[${i}].`, errors);
    }
}

function partOf(held: unknown, key: string): unknown {
    return held && typeof held === "object" ? Reflect.get(held, key) : undefined;
}

function refuseUnknownInChannels(channels: unknown, path: string, errors: string[]): void {
    refuseUnknownIn(channels, CHANNEL, path, errors);
    for (const [i, channel] of Array.isArray(channels) ? channels.entries() : []) {
        refuseUnknownIn(partOf(channel, "tags"), TAG, `${path}[${i}].tags`, errors);
        refuseUnknown(partOf(channel, "defaultReaction"), REACTION, `${path}[${i}].defaultReaction.`, errors);
    }
}

function refuseUnknownInBrand(brand: unknown, errors: string[]): void {
    refuseUnknown(brand, BRAND, "brand.", errors);
    refuseUnknown(partOf(brand, "footer"), FOOTER, "brand.footer.", errors);
    refuseUnknown(partOf(brand, "author"), AUTHOR, "brand.author.", errors);
}

export function validateKeys(config: GuildConfig, errors: string[]): void {
    refuseUnknown(config, TOP, "", errors);
    refuseUnknownInBrand(config.brand, errors);
    refuseUnknown(config.guild, GUILD, "guild.", errors);
    refuseUnknown(config.delete, DELETE, "delete.", errors);
    refuseUnknown(config.onboarding, ONBOARDING, "onboarding.", errors);
    refuseUnknownIn(config.roles, ROLE, "roles", errors);
    refuseUnknownIn(config.categories, CATEGORY, "categories", errors);
    refuseUnknownInChannels(config.rootChannels, "rootChannels", errors);
    refuseUnknownIn(config.permissions, PERMISSION, "permissions", errors);
    refuseUnknownIn(config.messages, MESSAGE, "messages", errors);
    refuseUnknownIn(config.webhooks, WEBHOOK, "webhooks", errors);
    for (const [i, category] of Array.isArray(config.categories) ? config.categories.entries() : []) {
        refuseUnknownInChannels(category.channels, `categories[${i}].channels`, errors);
    }
}
