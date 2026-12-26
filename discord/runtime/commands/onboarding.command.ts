import type { GuildOnboardingMode, GuildOnboardingPromptData } from "discord.js";
import { defineVerb } from "../../core/registries/verb.registry.ts";
import type { StateOnboarding } from "../../core/types/guild.types.ts";
import { fetchOnboarding } from "../readers/guild.reader.ts";
import { readJsonFile } from "./guild.difference.command.ts";

interface OnboardingPayload {
    mode?: GuildOnboardingMode;
    enabled?: boolean;
    defaultChannels?: string[];
    defaultChannelIds?: string[];
    prompts?: GuildOnboardingPromptData[];
}

interface OnboardingFlags {
    payload?: string | undefined;
    configJsonPath?: string | undefined;
}

function loadConfig(flags: OnboardingFlags): OnboardingPayload {
    if (flags.payload) {
        try {
            const payload: OnboardingPayload = JSON.parse(flags.payload);
            return payload;
        } catch (err) {
            const reason = err instanceof Error ? err.message : String(err);
            throw new Error(`--payload must be valid JSON: ${reason}`, { cause: err });
        }
    }
    if (!flags.configJsonPath) {
        throw new Error("guild:onboarding requires --configJsonPath or --payload");
    }
    return readJsonFile<OnboardingPayload>("guild:onboarding", flags.configJsonPath, "configJsonPath").config;
}

function named({ defaultChannelIds, ...config }: OnboardingPayload): OnboardingPayload {
    const defaultChannels = config.defaultChannels ?? defaultChannelIds;
    return defaultChannels ? { ...config, defaultChannels } : config;
}

function priorOf(current: StateOnboarding | null): OnboardingPayload | null {
    if (!current) {
        return null;
    }
    return {
        prompts: current.prompts.map((p) => ({
            ...p,
            options: p.options.map(({ channelIds, roleIds, ...shown }) => ({
                ...shown,
                channels: channelIds,
                roles: roleIds,
            })),
        })),
        defaultChannels: current.defaultChannelIds,
        enabled: current.enabled,
        ...(current.mode === null ? {} : { mode: current.mode }),
    };
}

export default defineVerb({
    meta: {
        name: "guild:onboarding",
        summary: "configure community-server onboarding flow from a JSON config file or inline payload",
        destructive: true,
        flags: [
            {
                name: "configJsonPath",
                type: "string",
                description: "path to JSON file with prompts, defaultChannels|defaultChannelIds, mode",
            },
            {
                name: "payload",
                type: "string",
                description:
                    "inline JSON-encoded payload (preferred when called by the applier with refs already resolved)",
            },
        ],
        examples: [
            'csdiscord guild:onboarding --configJsonPath "onboarding.declaration.json" --apply',
            'csdiscord guild:onboarding --payload \'{"mode":0,"enabled":false,"defaultChannels":[]}\' --apply',
        ],
    },
    async plan({ bridge, flags }) {
        const config = named(loadConfig(flags));
        const current = await fetchOnboarding(await bridge.getGuild());
        const defaultCount = config.defaultChannels?.length ?? 0;
        const promptCount = config.prompts?.length ?? 0;
        return {
            action: "set guild onboarding",
            newConfig: config,
            priorConfig: priorOf(current),
            description: `set onboarding: ${promptCount} prompts, ${defaultCount} default channels, mode=${config.mode ?? "default"}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        await guild.editOnboarding(plan.newConfig);
        const prior = plan.priorConfig ? "captured" : "none existed";
        return {
            result: { applied: true, promptCount: plan.newConfig.prompts?.length ?? 0 },
            inverse: null,
            summary: `guild onboarding configured with no inverse. To restore, run it again with plan.priorConfig (${prior})`,
        };
    },
});
