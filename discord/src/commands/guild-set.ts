import { defineVerb } from "../bridge/verb-registry.ts";
import { diffField, diffNumberField, diffBoolField } from "../applier/diff-helpers.ts";

const VERIFICATION_MAP = { none: 0, low: 1, medium: 2, high: 3, very_high: 4 };
const FILTER_MAP = { disabled: 0, members_without_roles: 1, all_members: 2 };
const NOTIFICATIONS_MAP = { all_messages: 0, only_mentions: 1 };

function nameFromValue(map: Record<string, number>, value: number): string {
    return Object.entries(map).find(([_, n]) => n === value)?.[0] ?? Object.keys(map)[0];
}

function diffEnumField(
    changes: any,
    prior: any,
    targetKey: string,
    priorKey: string,
    flagValue: any,
    currentNumeric: number,
    map: Record<string, number>,
    label: string,
): void {
    if (flagValue === undefined || flagValue === null) return;
    const numeric = map[String(flagValue).toLowerCase()];
    if (numeric === undefined) {
        throw new Error(`--${label} must be one of: ${Object.keys(map).join("|")}`);
    }
    if (numeric === currentNumeric) return;
    changes[targetKey] = numeric;
    prior[priorKey] = nameFromValue(map, currentNumeric);
}

function diffChannelRefField(changes: any, prior: any, key: string, flagValue: any, currentId: string | null): void {
    if (flagValue === undefined || flagValue === null || flagValue === currentId) return;
    changes[key] = flagValue === "null" ? null : flagValue;
    prior[key] = currentId ?? "null";
}

export default defineVerb({
    meta: {
        name: "guild:set",
        summary: "edit guild-level settings (name, description, verification, etc.)",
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
            { name: "locale", type: "string", description: "preferred locale, e.g. en-US" },
            { name: "boostBar", type: "boolean", description: "show/hide boost-progress bar" },
        ],
        examples: [
            'csd guild:set --description "dev-oriented hub" --apply',
            "csd guild:set --verification medium --notifications only_mentions --apply",
        ],
    },
    async plan({ bridge, flags }) {
        const guild = await bridge.getGuild();
        const changes: Record<string, any> = {};
        const prior: Record<string, any> = {};

        diffField(changes, prior, "name", flags.name, guild.name);
        diffField(changes, prior, "description", flags.description, guild.description ?? "");
        diffEnumField(
            changes,
            prior,
            "verificationLevel",
            "verification",
            flags.verification,
            guild.verificationLevel,
            VERIFICATION_MAP,
            "verification",
        );
        diffEnumField(
            changes,
            prior,
            "explicitContentFilter",
            "filter",
            flags.filter,
            guild.explicitContentFilter,
            FILTER_MAP,
            "filter",
        );
        diffEnumField(
            changes,
            prior,
            "defaultMessageNotifications",
            "notifications",
            flags.notifications,
            guild.defaultMessageNotifications,
            NOTIFICATIONS_MAP,
            "notifications",
        );
        diffChannelRefField(changes, prior, "afkChannel", flags.afkChannel, guild.afkChannelId);
        diffNumberField(changes, prior, "afkTimeout", flags.afkTimeout, guild.afkTimeout);
        diffChannelRefField(changes, prior, "systemChannel", flags.systemChannel, guild.systemChannelId);
        diffField(changes, prior, "preferredLocale", flags.locale, guild.preferredLocale);
        diffBoolField(changes, prior, "premiumProgressBarEnabled", flags.boostBar, guild.premiumProgressBarEnabled);

        const summary =
            Object.keys(changes).length === 0 ? "no-op (no changes)" : `edit guild: ${Object.keys(changes).join(", ")}`;
        return {
            action: "edit guild",
            changes,
            prior,
            description: summary,
        };
    },
    async apply({ bridge, plan }) {
        if (Object.keys(plan.changes).length === 0) {
            return { result: { changed: [] }, inverse: null, summary: "no-op (no guild changes)" };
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
