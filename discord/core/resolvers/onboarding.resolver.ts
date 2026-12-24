import { resolveChannel, resolveRole } from "./reference.resolver.ts";
import type { ConfigOnboarding, ConfigPrompt, ConfigPromptOption, RefMap } from "../types/preset.types.ts";
import type { LookupState } from "../types/guild.types.ts";

type Resolve = (ref: string, refMap: RefMap, state: LookupState) => string | null;

interface Lookup {
    refMap: RefMap;
    state: LookupState;
}

function translated(refs: string[] | undefined, resolve: Resolve, lookup: Lookup): string[] {
    if (!Array.isArray(refs)) {
        return [];
    }
    return refs.map((r) => resolve(String(r), lookup.refMap, lookup.state)).filter((id): id is string => Boolean(id));
}

function translatePromptOptions(options: ConfigPromptOption[] | undefined, lookup: Lookup): ConfigPromptOption[] {
    if (!Array.isArray(options)) {
        return [];
    }
    return options.map((o) => ({
        ...o,
        channels: translated(o.channels ?? o.channelIds, resolveChannel, lookup),
        roles: translated(o.roles ?? o.roleIds, resolveRole, lookup),
    }));
}

function translatePrompts(prompts: ConfigPrompt[] | undefined, lookup: Lookup): ConfigPrompt[] {
    if (!Array.isArray(prompts)) {
        return [];
    }
    return prompts.map((p) => ({ ...p, options: translatePromptOptions(p.options, lookup) }));
}

export function translateOnboardingPayload(payload: ConfigOnboarding, refMap: RefMap, state: LookupState) {
    const lookup = { refMap, state };
    const defaultChannels = translated(payload.defaultChannels ?? payload.defaultChannelIds, resolveChannel, lookup);
    return { ...payload, defaultChannels, prompts: translatePrompts(payload.prompts, lookup) };
}
