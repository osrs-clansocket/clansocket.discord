import guildOnboarding from "../commands/onboarding.command.ts";
import { translateOnboardingPayload } from "../../core/resolvers/onboarding.resolver.ts";
import { fetchCurrentState } from "../readers/guild.reader.ts";
import type { ExecutorContext } from "../../core/types/difference.types.ts";

export async function applyOnboarding(ctx: ExecutorContext): Promise<void> {
    const payload = ctx.diff.onboarding?.payload;
    if (!payload) {
        return;
    }
    const state = await fetchCurrentState(ctx.bridge);
    const translated = translateOnboardingPayload(payload, ctx.refMap, state);
    await ctx.run("guild.onboarding", guildOnboarding, { payload: JSON.stringify(translated) });
}
