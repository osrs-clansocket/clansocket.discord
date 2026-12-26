import { listPermissionNames } from "../converters/permission.converter.ts";
import { isSnowflake } from "../predicates/snowflake.predicate.ts";
import { isHexColor } from "../predicates/colour.predicate.ts";
import { validateMode } from "./preset.validator.ts";
import { validateKeys } from "./preset.key.validator.ts";
import { validatePolicy } from "./orphan.validator.ts";
import { validateBrand } from "./brand.validator.ts";
import { FILTER_MAP, NOTIFICATIONS_MAP, VERIFICATION_MAP } from "../constants/guild.constants.ts";
import type {
    ConfigCategory,
    ConfigChannel,
    ConfigDelete,
    ConfigEntity,
    ConfigGuild,
    ConfigMessage,
    ConfigPermission,
    ConfigRole,
    ConfigWebhook,
    GuildConfig,
    PermissionList,
} from "../types/preset.types.ts";

const VALID_CHANNEL_TYPES = ["text", "voice", "forum", "announcement", "stage", "media"];
const VALID_VERIFICATION = Object.keys(VERIFICATION_MAP);
const VALID_FILTER = Object.keys(FILTER_MAP);
const VALID_NOTIFICATIONS = Object.keys(NOTIFICATIONS_MAP);

interface ValidationContext {
    errors: string[];
    roleRefs: Set<string>;
    categoryRefs: Set<string>;
    channelRefs: Set<string>;
    validPerms: Set<string>;
}

interface EntityKind {
    refs: Set<string>;
    earlier: string;
}

function asList<T>(list: T[] | undefined): T[] {
    return Array.isArray(list) ? list : [];
}

function oneOf(value: string | undefined, allowed: string[], label: string, errors: string[]): void {
    if (value === undefined || value === null || allowed.includes(value)) {
        return;
    }
    errors.push(`${label} must be one of ${allowed.join("|")}, got "${value}"`);
}

function validateEntity(entity: ConfigEntity, path: string, kind: EntityKind, ctx: ValidationContext): void {
    if (!entity.ref) {
        ctx.errors.push(`${path}.ref required`);
    }
    if (!entity.name) {
        ctx.errors.push(`${path}.name required`);
    }
    if (entity.ref && kind.refs.has(entity.ref)) {
        ctx.errors.push(`${path}.ref "${entity.ref}" duplicates ${kind.earlier}`);
    }
    if (entity.ref) {
        kind.refs.add(entity.ref);
    }
    if (entity.id && !isSnowflake(String(entity.id))) {
        ctx.errors.push(`${path}.id "${entity.id}" not a snowflake`);
    }
}

function validateGuild(guild: ConfigGuild | undefined, errors: string[]): void {
    if (!guild) {
        return;
    }
    oneOf(guild.verification, VALID_VERIFICATION, "guild.verification", errors);
    oneOf(guild.filter, VALID_FILTER, "guild.filter", errors);
    oneOf(guild.notifications, VALID_NOTIFICATIONS, "guild.notifications", errors);
}

function validatePermList(list: PermissionList | undefined, label: string, ctx: ValidationContext): void {
    if (!list) {
        return;
    }
    const items = Array.isArray(list) ? list : String(list).split(",");
    for (const p of items) {
        const trimmed = p.trim();
        if (trimmed && !ctx.validPerms.has(trimmed)) {
            ctx.errors.push(`${label}: unknown permission "${trimmed}"`);
        }
    }
}

function validateRoles(roles: ConfigRole[] | undefined, ctx: ValidationContext): void {
    const kind = { refs: ctx.roleRefs, earlier: "an earlier role or @everyone" };
    for (const [i, r] of asList(roles).entries()) {
        validateEntity(r, `roles[${i}]`, kind, ctx);
        if (r.color && !isHexColor(r.color)) {
            ctx.errors.push(`roles[${i}].color "${r.color}" must be #RRGGBB`);
        }
        validatePermList(r.perms, `roles[${i}].perms`, ctx);
    }
}

function validateChannel(ch: ConfigChannel, path: string, ctx: ValidationContext): void {
    validateEntity(ch, path, { refs: ctx.channelRefs, earlier: "an earlier channel" }, ctx);
    if (ch.type) {
        oneOf(ch.type, VALID_CHANNEL_TYPES, `${path}.type`, ctx.errors);
    }
}

function validateCategories(categories: ConfigCategory[] | undefined, ctx: ValidationContext): void {
    const kind = { refs: ctx.categoryRefs, earlier: "an earlier category" };
    for (const [i, c] of asList(categories).entries()) {
        validateEntity(c, `categories[${i}]`, kind, ctx);
        for (const [j, ch] of asList(c.channels).entries()) {
            validateChannel(ch, `categories[${i}].channels[${j}]`, ctx);
        }
    }
}

function validateRootChannels(rootChannels: ConfigChannel[] | undefined, ctx: ValidationContext): void {
    for (const [i, ch] of asList(rootChannels).entries()) {
        validateChannel(ch, `rootChannels[${i}]`, ctx);
    }
}

function isKnownChannelRef(ref: string, ctx: ValidationContext): boolean {
    return ctx.channelRefs.has(ref) || ctx.categoryRefs.has(ref) || isSnowflake(ref);
}

function validatePermission(p: ConfigPermission, i: number, ctx: ValidationContext): void {
    if (!p.channel) {
        ctx.errors.push(`permissions[${i}].channel required`);
    }
    if (!p.role) {
        ctx.errors.push(`permissions[${i}].role required`);
    }
    if (p.channel && !isKnownChannelRef(p.channel, ctx)) {
        ctx.errors.push(`permissions[${i}].channel "${p.channel}" not a known ref or snowflake`);
    }
    if (p.role && !ctx.roleRefs.has(p.role) && !isSnowflake(p.role)) {
        ctx.errors.push(`permissions[${i}].role "${p.role}" not a known ref or snowflake`);
    }
    validatePermList(p.allow, `permissions[${i}].allow`, ctx);
    validatePermList(p.deny, `permissions[${i}].deny`, ctx);
}

function validatePermissions(permissions: ConfigPermission[] | undefined, ctx: ValidationContext): void {
    for (const [i, p] of asList(permissions).entries()) {
        validatePermission(p, i, ctx);
    }
}

function validateMessage(m: ConfigMessage, i: number, ctx: ValidationContext): void {
    if (!m.channel) {
        ctx.errors.push(`messages[${i}].channel required`);
    }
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

function validateMessages(messages: ConfigMessage[] | undefined, ctx: ValidationContext): void {
    for (const [i, m] of asList(messages).entries()) {
        validateMessage(m, i, ctx);
    }
}

function validateWebhooks(webhooks: ConfigWebhook[] | undefined, ctx: ValidationContext): void {
    for (const [i, w] of asList(webhooks).entries()) {
        for (const key of ["ref", "channel", "name"] as const) {
            if (!w[key]) {
                ctx.errors.push(`webhooks[${i}].${key} required`);
            }
        }
        if (w.channel && !isKnownChannelRef(w.channel, ctx)) {
            ctx.errors.push(`webhooks[${i}].channel "${w.channel}" not a known channel ref or snowflake`);
        }
    }
}

function validateDelete(deleteSpec: ConfigDelete | undefined, errors: string[]): void {
    for (const [key, noun] of [
        ["channels", "channel"],
        ["categories", "category"],
        ["roles", "role"],
    ] as const) {
        if (deleteSpec?.[key] && !Array.isArray(deleteSpec[key])) {
            errors.push(`delete.${key} must be an array of ${noun} ids`);
        }
    }
}

export function validateConfig(config: GuildConfig | null | undefined) {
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
    validateKeys(config, ctx.errors);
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
