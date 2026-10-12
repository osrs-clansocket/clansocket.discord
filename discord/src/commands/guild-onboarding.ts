import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineVerb } from "../bridge/verb-registry.ts";

function loadConfig(flags: any): any {
    if (flags.payload) {
        try {
            return JSON.parse(flags.payload);
        } catch (err: any) {
            throw new Error(`--payload must be valid JSON: ${err.message}`, { cause: err });
        }
    }
    if (!flags.configJsonPath) {
        throw new Error("guild:onboarding requires --configJsonPath or --payload");
    }
    const path = resolve(process.cwd(), flags.configJsonPath);
    if (!existsSync(path)) throw new Error(`config file not found at ${path}`);
    try {
        return JSON.parse(readFileSync(path, "utf8"));
    } catch (err: any) {
        throw new Error(`config file is not valid JSON: ${err.message}`, { cause: err });
    }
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
            'csd guild:onboarding --configJsonPath "onboarding-config.json" --apply',
            'csd guild:onboarding --payload \'{"mode":0,"enabled":false,"defaultChannels":[]}\' --apply',
        ],
    },
    async plan({ bridge, flags }) {
        const config = loadConfig(flags);
        const guild = await bridge.getGuild();
        const current = await guild.fetchOnboarding().catch(() => null);
        const priorConfig = current
            ? {
                  prompts: current.prompts.map((p) => ({
                      id: p.id,
                      title: p.title,
                      type: p.type,
                      options: p.options.map((o) => ({
                          id: o.id,
                          title: o.title,
                          channelIds: o.channelIds,
                          roleIds: o.roleIds,
                      })),
                  })),
                  defaultChannelIds: current.defaultChannelIds ? [...current.defaultChannelIds] : [],
                  enabled: current.enabled ?? false,
                  mode: current.mode ?? null,
              }
            : null;
        const defaultCount = config.defaultChannels?.length ?? config.defaultChannelIds?.length ?? 0;
        return {
            action: "set guild onboarding",
            newConfig: config,
            priorConfig,
            description: `set onboarding: ${config.prompts?.length ?? 0} prompts, ${defaultCount} default channels, mode=${config.mode ?? "default"}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        await guild.editOnboarding(plan.newConfig);
        return {
            result: { applied: true, promptCount: plan.newConfig.prompts?.length ?? 0 },
            inverse: null,
            summary: `guild onboarding configured (no inverse — re-run with prior config from plan.priorConfig if needed: ${plan.priorConfig ? "captured" : "none existed"})`,
        };
    },
});
