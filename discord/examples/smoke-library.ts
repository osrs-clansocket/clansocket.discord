import { config as loadDotenv } from "dotenv";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createBridge, encodePermissions, decodePermissions, loadVerbs, getVerb } from "../src/index.ts";

const envPath = resolve(process.cwd(), ".env");
if (existsSync(envPath)) loadDotenv({ path: envPath });

await loadVerbs();

const bridge = createBridge({
    botToken: process.env.DISCORD_BOT_TOKEN,
    guildId: process.env.DISCORD_GUILD_ID,
    ownerUserId: process.env.DISCORD_OWNER_USER_ID,
});

try {
    const guildInfo = getVerb("guild:info")!;
    const channelList = getVerb("channel:list")!;
    const roleList = getVerb("role:list")!;

    const info = await guildInfo.run!({ bridge, flags: {} });
    const channels = await channelList.run!({ bridge, flags: {} });
    const roles = await roleList.run!({ bridge, flags: { decoded: true } });

    const sampleBits = encodePermissions("ManageMessages,SendMessages,EmbedLinks");
    const sampleNames = decodePermissions(sampleBits);

    process.stdout.write(
        JSON.stringify(
            {
                guild: info,
                channelCount: channels.length,
                roleCount: roles.length,
                sampleChannel: channels[0] ?? null,
                sampleRole: roles[0] ?? null,
                permissionsRoundTrip: { bits: sampleBits.toString(), names: sampleNames },
            },
            null,
            2,
        ) + "\n",
    );
} finally {
    await bridge.close();
}
