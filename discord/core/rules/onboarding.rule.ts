import type { ConfigOnboarding, ConfigPrompt, ConfigPromptOption } from "../types/preset.types.ts";
import type { StateOnboarding, StatePrompt, StatePromptOption } from "../types/guild.types.ts";

const PROMPT_KEYS = ["title", "type", "singleSelect", "required", "inOnboarding"] as const;

function sameIds(desired: string[], current: string[]): boolean {
    return desired.length === current.length && desired.every((id) => current.includes(id));
}

function sameOption(desired: ConfigPromptOption, current: StatePromptOption | undefined): boolean {
    return (
        current !== undefined &&
        desired.title === current.title &&
        (desired["description"] ?? null) === current.description &&
        sameIds(desired.channels ?? [], current.channelIds) &&
        sameIds(desired.roles ?? [], current.roleIds)
    );
}

function samePrompt(desired: ConfigPrompt, current: StatePrompt | undefined): boolean {
    const options = desired.options ?? [];
    return (
        current !== undefined &&
        PROMPT_KEYS.every((key) => desired[key] === undefined || desired[key] === current[key]) &&
        options.length === current.options.length &&
        options.every((option, i) => sameOption(option, current.options[i]))
    );
}

export function channelsNamed(onboarding: ConfigOnboarding): string[] {
    const answers = (onboarding.prompts ?? []).flatMap((prompt) => prompt.options ?? []);
    return [...(onboarding.defaultChannels ?? []), ...answers.flatMap((option) => option.channels ?? [])];
}

export function sameOnboarding(desired: ConfigOnboarding, current: StateOnboarding | null): boolean {
    const prompts = desired.prompts ?? [];
    return (
        current !== null &&
        desired.mode === current.mode &&
        (desired.enabled === undefined || desired.enabled === current.enabled) &&
        sameIds(desired.defaultChannels ?? [], current.defaultChannelIds) &&
        prompts.length === current.prompts.length &&
        prompts.every((prompt, i) => samePrompt(prompt, current.prompts[i]))
    );
}
