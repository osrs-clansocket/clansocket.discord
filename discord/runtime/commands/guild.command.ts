import { Locale, type Guild, type GuildEditOptions } from "discord.js";
import { defineVerb } from "../../core/registries/verb.registry.ts";
import { FieldEdit, labelOf } from "../../core/rules/difference.rule.ts";
import { FILTER_MAP, NOTIFICATIONS_MAP, VERIFICATION_MAP } from "../../core/constants/guild.constants.ts";

type EnumKey = "verificationLevel" | "explicitContentFilter" | "defaultMessageNotifications";

interface EnumField {
    key: EnumKey;
    flag: "verification" | "filter" | "notifications";
    map: Record<string, number>;
}

const ENUM_FIELDS: readonly EnumField[] = [
    { key: "verificationLevel", flag: "verification", map: VERIFICATION_MAP },
    { key: "explicitContentFilter", flag: "filter", map: FILTER_MAP },
    { key: "defaultMessageNotifications", flag: "notifications", map: NOTIFICATIONS_MAP },
];

interface GuildSetFlags {
    name?: string | undefined;
    description?: string | undefined;
    verification?: string | undefined;
    filter?: string | undefined;
    notifications?: string | undefined;
    afkChannel?: string | undefined;
    afkTimeout?: number | undefined;
    systemChannel?: string | undefined;
    locale?: string | undefined;
    boostBar?: boolean | undefined;
}

function diffEnumField(
    edit: FieldEdit<GuildEditOptions>,
    field: EnumField,
    flagValue: string | undefined,
    current: number,
): void {
    if (flagValue === undefined) {
        return;
    }
    const numeric = field.map[flagValue.toLowerCase()];
    if (numeric === undefined) {
        throw new Error(`--${field.flag} must be one of: ${Object.keys(field.map).join("|")}`);
    }
    if (numeric !== current) {
        edit.field(field.key, numeric, current, field.flag);
        edit.prior[field.flag] = labelOf(field.map, current, Object.keys(field.map)[0] ?? String(current));
    }
}

function localeOf(text: string | undefined): Locale | undefined {
    if (text === undefined) {
        return undefined;
    }
    const locale = Object.values(Locale).find((l) => l === text);
    if (locale === undefined) {
        throw new Error(`--locale must be a Discord locale such as en-US, got "${text}"`);
    }
    return locale;
}

function nullableRef(text: string | undefined): string | null | undefined {
    return text === "null" ? null : text;
}

function guildEditOf(flags: GuildSetFlags, guild: Guild): FieldEdit<GuildEditOptions> {
    const edit = new FieldEdit<GuildEditOptions>();
    edit.field("name", flags.name, guild.name);
    edit.field("description", flags.description, guild.description ?? "");
    const current: Record<EnumKey, number> = {
        verificationLevel: guild.verificationLevel,
        explicitContentFilter: guild.explicitContentFilter,
        defaultMessageNotifications: guild.defaultMessageNotifications,
    };
    for (const field of ENUM_FIELDS) {
        diffEnumField(edit, field, flags[field.flag], current[field.key]);
    }
    edit.nullable("afkChannel", nullableRef(flags.afkChannel), guild.afkChannelId);
    edit.field("afkTimeout", flags.afkTimeout, guild.afkTimeout);
    edit.nullable("systemChannel", nullableRef(flags.systemChannel), guild.systemChannelId);
    edit.field("preferredLocale", localeOf(flags.locale), guild.preferredLocale, "locale");
    edit.field("premiumProgressBarEnabled", flags.boostBar, guild.premiumProgressBarEnabled, "boostBar");
    return edit;
}

export const guildInfo = defineVerb({
    meta: {
        name: "guild:info",
        summary: "show the target guild's basic facts (name, id, member count, owner, channel + role counts)",
        destructive: false,
        flags: [{ name: "pretty", type: "boolean", description: "pretty-print JSON output" }],
        examples: ["csdiscord guild:info", "csdiscord guild:info --pretty"],
    },
    async run({ bridge }) {
        const guild = await bridge.getGuild();
        await guild.channels.fetch();
        await guild.roles.fetch();
        return {
            id: guild.id,
            name: guild.name,
            ownerId: guild.ownerId,
            memberCount: guild.memberCount,
            channelCount: guild.channels.cache.size,
            roleCount: guild.roles.cache.size,
            createdAt: guild.createdAt.toISOString(),
        };
    },
});

export const guildSet = defineVerb({
    meta: {
        name: "guild:set",
        summary: "edit guild-level settings (name, description, verification, and so on)",
        destructive: true,
        flags: [
            { name: "name", type: "string", description: "guild name" },
            { name: "description", type: "string", description: "guild description (shown in invite + discovery)" },
            { name: "verification", type: "string", description: "none | low | medium | high | very_high" },
            {
                name: "filter",
                type: "string",
                description: "content filter: disabled | members_without_roles | all_members",
            },
            {
                name: "notifications",
                type: "string",
                description: "default notifications: all_messages | only_mentions",
            },
            { name: "afkChannel", type: "string", description: "AFK voice channel id" },
            { name: "afkTimeout", type: "number", description: "AFK timeout in seconds" },
            { name: "systemChannel", type: "string", description: "system channel id (joins, boosts)" },
            { name: "locale", type: "string", description: "preferred locale, such as en-US" },
            { name: "boostBar", type: "boolean", description: "show/hide boost-progress bar" },
        ],
        examples: [
            'csdiscord guild:set --description "dev-oriented hub" --apply',
            "csdiscord guild:set --verification medium --notifications only_mentions --apply",
        ],
    },
    async plan({ bridge, flags }) {
        const edit = guildEditOf(flags, await bridge.getGuild());
        const summary = edit.empty ? "no-op (no changes)" : `edit guild: ${Object.keys(edit.changes).join(", ")}`;
        return { action: "edit guild", changes: edit.changes, prior: edit.prior, description: summary };
    },
    async apply({ bridge, plan }) {
        if (Object.keys(plan.changes).length === 0) {
            return { result: { changed: [] as string[] }, inverse: null, summary: "no-op (no guild changes)" };
        }
        const guild = await bridge.getGuild();
        await guild.edit(plan.changes);
        return {
            result: { changed: Object.keys(plan.changes) },
            inverse: { verb: "guild:set", args: plan.prior },
            summary: `edited guild: ${Object.keys(plan.changes).join(", ")}`,
        };
    },
});
