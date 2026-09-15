import { listPermissionNames } from "../bridge/permissions-encoder.ts";
import { isSnowflake, isHexColor } from "../bridge/validation-helpers.ts";
import { validateMode, validatePolicy } from "./mode-policy-validator.ts";
import { validateBrand } from "./brand-validator.ts";

const VALID_CHANNEL_TYPES = ["text", "voice", "forum", "announcement", "stage", "media"];
const VALID_VERIFICATION = ["none", "low", "medium", "high", "very_high"];
const VALID_FILTER = ["disabled", "members_without_roles", "all_members"];
const VALID_NOTIFICATIONS = ["all_messages", "only_mentions"];

interface ValidationContext {
    errors: string[];
    roleRefs: Set<string>;
    categoryRefs: Set<string>;
    channelRefs: Set<string>;
    validPerms: Set<string>;
}

function validateGuild(guild: any, errors: string[]): void {
    if (!guild) return;
    if (
        guild.verification !== undefined &&
        guild.verification !== null &&
        !VALID_VERIFICATION.includes(guild.verification)
    ) {
        errors.push(`guild.verification must be one of ${VALID_VERIFICATION.join("|")}, got "${guild.verification}"`);
    }
    if (guild.filter !== undefined && guild.filter !== null && !VALID_FILTER.includes(guild.filter)) {
        errors.push(`guild.filter must be one of ${VALID_FILTER.join("|")}, got "${guild.filter}"`);
    }
    if (
        guild.notifications !== undefined &&
        guild.notifications !== null &&
        !VALID_NOTIFICATIONS.includes(guild.notifications)
    ) {
        errors.push(
            `guild.notifications must be one of ${VALID_NOTIFICATIONS.join("|")}, got "${guild.notifications}"`,
        );
    }
}

function validatePermList(list: any, label: string, ctx: ValidationContext): void {
    if (!list) return;
    const items = Array.isArray(list) ? list : String(list).split(",");
    for (const p of items) {
        const trimmed = p.trim();
        if (trimmed && !ctx.validPerms.has(trimmed)) {
            ctx.errors.push(`${label}: unknown permission "${trimmed}"`);
        }
    }
}

function validateRoles(roles: any[] | undefined, ctx: ValidationContext): void {
    if (!Array.isArray(roles)) return;
    for (const [i, r] of roles.entries()) {
        if (!r.ref) ctx.errors.push(`roles[${i}].ref required`);
        if (!r.name) ctx.errors.push(`roles[${i}].name required`);
        if (r.ref && ctx.roleRefs.has(r.ref)) {
            ctx.errors.push(`roles[${i}].ref "${r.ref}" duplicates an earlier role or @everyone`);
        }
        if (r.ref) ctx.roleRefs.add(r.ref);
        if (r.color && !isHexColor(r.color)) {
            ctx.errors.push(`roles[${i}].color "${r.color}" must be #RRGGBB`);
        }
        if (r.id && !isSnowflake(String(r.id))) {
            ctx.errors.push(`roles[${i}].id "${r.id}" not a snowflake`);
        }
        validatePermList(r.perms, `roles[${i}].perms`, ctx);
    }
}

function validateChannel(ch: any, path: string, ctx: ValidationContext): void {
    if (!ch.ref) ctx.errors.push(`${path}.ref required`);
    if (!ch.name) ctx.errors.push(`${path}.name required`);
    if (ch.ref && ctx.channelRefs.has(ch.ref)) {
        ctx.errors.push(`${path}.ref "${ch.ref}" duplicates an earlier channel`);
    }
    if (ch.ref) ctx.channelRefs.add(ch.ref);
    if (ch.id && !isSnowflake(String(ch.id))) {
        ctx.errors.push(`${path}.id "${ch.id}" not a snowflake`);
    }
    if (ch.type && !VALID_CHANNEL_TYPES.includes(ch.type)) {
        ctx.errors.push(`${path}.type must be one of ${VALID_CHANNEL_TYPES.join("|")}, got "${ch.type}"`);
    }
}

function validateCategories(categories: any[] | undefined, ctx: ValidationContext): void {
    if (!Array.isArray(categories)) return;
    for (const [i, c] of categories.entries()) {
        if (!c.ref) ctx.errors.push(`categories[${i}].ref required`);
        if (!c.name) ctx.errors.push(`categories[${i}].name required`);
        if (c.ref && ctx.categoryRefs.has(c.ref)) {
            ctx.errors.push(`categories[${i}].ref "${c.ref}" duplicates an earlier category`);
        }
        if (c.ref) ctx.categoryRefs.add(c.ref);
        if (c.id && !isSnowflake(String(c.id))) {
            ctx.errors.push(`categories[${i}].id "${c.id}" not a snowflake`);
        }
        if (Array.isArray(c.channels)) {
            for (const [j, ch] of c.channels.entries()) {
                validateChannel(ch, `categories[${i}].channels[${j}]`, ctx);
            }
        }
    }
}

function validateRootChannels(rootChannels: any[] | undefined, ctx: ValidationContext): void {
    if (!Array.isArray(rootChannels)) return;
    for (const [i, ch] of rootChannels.entries()) {
        validateChannel(ch, `rootChannels[${i}]`, ctx);
    }
}

function isKnownChannelRef(ref: string, ctx: ValidationContext): boolean {
    return ctx.channelRefs.has(ref) || ctx.categoryRefs.has(ref) || isSnowflake(ref);
}

function validatePermissions(permissions: any[] | undefined, ctx: ValidationContext): void {
    if (!Array.isArray(permissions)) return;
    for (const [i, p] of permissions.entries()) {
        if (!p.channel) ctx.errors.push(`permissions[${i}].channel required`);
        if (!p.role) ctx.errors.push(`permissions[${i}].role required`);
        if (p.channel && !isKnownChannelRef(p.channel, ctx)) {
            ctx.errors.push(`permissions[${i}].channel "${p.channel}" not a known ref or snowflake`);
        }
        if (p.role && !ctx.roleRefs.has(p.role) && !isSnowflake(p.role)) {
            ctx.errors.push(`permissions[${i}].role "${p.role}" not a known ref or snowflake`);
        }
        validatePermList(p.allow, `permissions[${i}].allow`, ctx);
        validatePermList(p.deny, `permissions[${i}].deny`, ctx);
    }
}

function validateMessages(messages: any[] | undefined, ctx: ValidationContext): void {
    if (!Array.isArray(messages)) return;
    for (const [i, m] of messages.entries()) {
        if (!m.channel) ctx.errors.push(`messages[${i}].channel required`);
        if (!m.content && !m.embed && !m.components) {
            ctx.errors.push(`messages[${i}] requires content, embed, or components`);
        }
        if (m.channel && !ctx.channelRefs.has(m.channel) && !isSnowflake(m.channel)) {
            ctx.errors.push(`messages[${i}].channel "${m.channel}" not a known channel ref or snowflake`);
        }
        if (!m.idempotencyKey) {
            ctx.errors.push(
                `messages[${i}].idempotencyKey required (used to detect re-sends; if a message with this key exists in channel, skip)`,
            );
        }
    }
}

function validateWebhooks(webhooks: any[] | undefined, ctx: ValidationContext): void {
    if (!Array.isArray(webhooks)) return;
    for (const [i, w] of webhooks.entries()) {
        if (!w.ref) ctx.errors.push(`webhooks[${i}].ref required`);
        if (!w.channel) ctx.errors.push(`webhooks[${i}].channel required`);
        if (!w.name) ctx.errors.push(`webhooks[${i}].name required`);
        if (w.channel && !isKnownChannelRef(w.channel, ctx)) {
            ctx.errors.push(`webhooks[${i}].channel "${w.channel}" not a known channel ref or snowflake`);
        }
    }
}

function validateDelete(deleteSpec: any, errors: string[]): void {
    if (!deleteSpec) return;
    if (deleteSpec.channels && !Array.isArray(deleteSpec.channels)) {
        errors.push("delete.channels must be an array of channel ids");
    }
    if (deleteSpec.categories && !Array.isArray(deleteSpec.categories)) {
        errors.push("delete.categories must be an array of category ids");
    }
    if (deleteSpec.roles && !Array.isArray(deleteSpec.roles)) {
        errors.push("delete.roles must be an array of role ids");
    }
}

export function validateConfig(config: any) {
    if (!config || typeof config !== "object") {
        return { valid: false, errors: ["config must be an object"] };
    }
    const ctx: ValidationContext = {
        errors: [],
        roleRefs: new Set(["@everyone"]),
        categoryRefs: new Set<string>(),
        channelRefs: new Set<string>(),
        validPerms: new Set(listPermissionNames()),
    };

    validateMode(config.mode, ctx.errors);
    validatePolicy(config.policy, ctx.errors);
    validateBrand(config.brand, ctx.errors);
    validateGuild(config.guild, ctx.errors);
    validateRoles(config.roles, ctx);
    validateCategories(config.categories, ctx);
    validateRootChannels(config.rootChannels, ctx);
    validatePermissions(config.permissions, ctx);
    validateMessages(config.messages, ctx);
    validateWebhooks(config.webhooks, ctx);
    validateDelete(config.delete, ctx.errors);

    return { valid: ctx.errors.length === 0, errors: ctx.errors };
}
