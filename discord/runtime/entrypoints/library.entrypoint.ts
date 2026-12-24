import { createBridge, encodePermissions, decodePermissions, loadVerbs, getVerb } from "../packages/library.package.ts";
import { loadEnvFile } from "../resolvers/setting.resolver.ts";
import type { Bridge } from "../../core/types/bridge.types.ts";
import type { FlagsOf, VerbFlag } from "../../core/types/verb.types.ts";

const INDENT = 2;

loadEnvFile();

await loadVerbs();

const bridge = createBridge({
    botToken: process.env["DISCORD_BOT_TOKEN"],
    guildId: process.env["DISCORD_GUILD_ID"],
    ownerUserId: process.env["DISCORD_OWNER_USER_ID"],
});

async function runRead(name: string, target: Bridge, flags: FlagsOf<readonly VerbFlag[]> = {}): Promise<unknown> {
    const verb = getVerb(name);
    if (!verb?.run) {
        throw new Error(`verb ${name} is not a read verb`);
    }
    return verb.run({ bridge: target, flags });
}

function listOf(value: unknown): unknown[] {
    return Array.isArray(value) ? value : [];
}

try {
    const info = await runRead("guild:info", bridge);
    const channels = listOf(await runRead("channel:list", bridge));
    const roles = listOf(await runRead("role:list", bridge, { decoded: true }));

    const sampleBits = encodePermissions("ManageMessages,SendMessages,EmbedLinks");
    const sampleNames = decodePermissions(sampleBits);

    process.stdout.write(
        `${JSON.stringify(
            {
                guild: info,
                channelCount: channels.length,
                roleCount: roles.length,
                sampleChannel: channels[0] ?? null,
                sampleRole: roles[0] ?? null,
                permissionsRoundTrip: { bits: sampleBits.toString(), names: sampleNames },
            },
            null,
            INDENT,
        )}\n`,
    );
} finally {
    await bridge.close();
}
