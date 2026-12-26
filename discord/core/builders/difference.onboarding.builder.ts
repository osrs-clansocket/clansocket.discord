import { channelsNamed, sameOnboarding } from "../rules/onboarding.rule.ts";
import { translateOnboardingPayload } from "../resolvers/onboarding.resolver.ts";
import type { Diff } from "../types/difference.types.ts";
import type { GuildConfig, RefMap } from "../types/preset.types.ts";
import type { GuildState } from "../types/guild.types.ts";

export function computeOnboardingDiff(config: GuildConfig, state: GuildState, refMap: RefMap, diff: Diff): void {
    if (!config.onboarding) {
        return;
    }
    const desired = translateOnboardingPayload(config.onboarding, refMap, state);
    const replaced = new Set(diff.channels.create.map((ch) => ch.replacesId));
    const moved = channelsNamed(desired).some((id) => replaced.has(id));
    if (moved || !sameOnboarding(desired, state.onboarding)) {
        diff.onboarding = { payload: config.onboarding, priorConfig: state.onboarding };
    }
}
