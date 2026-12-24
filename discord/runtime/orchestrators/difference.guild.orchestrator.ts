import { guildSet } from "../commands/guild.command.ts";
import { guildIcon, guildBanner, guildSplash } from "../commands/guild.image.command.ts";
import type { ExecutorContext } from "../../core/types/difference.types.ts";

export async function applyGuild(ctx: ExecutorContext): Promise<void> {
    const guild = ctx.diff.guild;
    if (!guild) {
        return;
    }
    const { changes, icon, banner, splash } = guild;
    if (Object.keys(changes).length > 0) {
        await ctx.run("guild.set", guildSet, changes);
    }
    if (icon) {
        await ctx.run("guild.icon", guildIcon, { path: icon.path });
    }
    if (banner) {
        await ctx.run("guild.banner", guildBanner, { path: banner.path });
    }
    if (splash) {
        await ctx.run("guild.splash", guildSplash, { path: splash.path });
    }
}
