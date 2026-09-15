import { Client, GatewayIntentBits } from "discord.js";
import { resolveConfig } from "./config-resolver.ts";

const DEFAULT_INTENTS = [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
];

export function createBridge(input: Record<string, any> = {}) {
    const config = resolveConfig(input);
    const intents = input.intents ?? DEFAULT_INTENTS;
    let client: Client | null = null;
    let guildPromise: Promise<any> | null = null;

    async function connect() {
        if (client) return client;
        const c = new Client({ intents });
        await c.login(config.botToken);
        await new Promise((res) => c.once("clientReady", res));
        client = c;
        return client;
    }

    async function resolveGuild() {
        if (guildPromise) return guildPromise;
        guildPromise = (async () => {
            const c = await connect();
            const g = await c.guilds.fetch(config.guildId);
            if (!g) throw new Error(`bridge: guild ${config.guildId} not visible to this bot — invite the bot first`);
            return g;
        })();
        return guildPromise;
    }

    return {
        config,
        async ready() {
            await resolveGuild();
            return this;
        },
        async getClient() {
            return connect();
        },
        async getGuild() {
            return resolveGuild();
        },
        async close() {
            if (client) {
                await client.destroy();
                client = null;
                guildPromise = null;
            }
        },
    };
}
