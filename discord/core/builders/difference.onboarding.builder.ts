import { sameOnboarding } from "../rules/difference.rule.ts";
import type { OnboardingDiff } from "../types/difference.types.ts";
import type { GuildConfig } from "../types/preset.types.ts";
import type { GuildState } from "../types/guild.types.ts";

export function computeOnboardingDiff(config: GuildConfig, state: GuildState): OnboardingDiff | null {
    if (!config.onboarding || sameOnboarding(config.onboarding, state.onboarding)) {
        return null;
    }
    return { payload: config.onboarding, priorConfig: state.onboarding };
}
