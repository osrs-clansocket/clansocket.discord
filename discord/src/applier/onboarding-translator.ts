import { resolveChannel, resolveRole } from "./diff-helpers.ts";

function translateChannelRefs(refs: any[] | undefined, refMap: any, state: any): string[] {
    if (!Array.isArray(refs)) return [];
    return refs.map((r) => resolveChannel(String(r), refMap, state)).filter((id): id is string => Boolean(id));
}

function translateRoleRefs(refs: any[] | undefined, refMap: any, state: any): string[] {
    if (!Array.isArray(refs)) return [];
    return refs.map((r) => resolveRole(String(r), refMap, state)).filter((id): id is string => Boolean(id));
}

function translatePromptOptions(options: any[] | undefined, refMap: any, state: any): any[] {
    if (!Array.isArray(options)) return [];
    return options.map((o) => ({
        ...o,
        channels: translateChannelRefs(o.channels ?? o.channelIds, refMap, state),
        roles: translateRoleRefs(o.roles ?? o.roleIds, refMap, state),
    }));
}

function translatePrompts(prompts: any[] | undefined, refMap: any, state: any): any[] {
    if (!Array.isArray(prompts)) return [];
    return prompts.map((p) => ({ ...p, options: translatePromptOptions(p.options, refMap, state) }));
}

export function translateOnboardingPayload(payload: any, refMap: any, state: any): any {
    const defaultChannels = translateChannelRefs(payload.defaultChannels ?? payload.defaultChannelIds, refMap, state);
    return {
        ...payload,
        defaultChannels,
        prompts: translatePrompts(payload.prompts, refMap, state),
    };
}
