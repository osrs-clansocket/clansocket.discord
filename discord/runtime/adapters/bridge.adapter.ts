import { Client, GatewayIntentBits, type Guild, type RESTJSONErrorCodes } from "discord.js";
import { type BridgeInput, resolveConfig } from "../resolvers/setting.resolver.ts";
import type { Bridge, BridgeConfig } from "../../core/types/bridge.types.ts";

const DEFAULT_INTENTS = [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
];

export function absentOn(code: RESTJSONErrorCodes): (error: unknown) => null {
    return (error) => {
        if (error instanceof Error && "code" in error && error.code === code) {
            return null;
        }
        throw error;
    };
}

class DiscordBridge implements Bridge {
    readonly config: Readonly<BridgeConfig>;
    private readonly intents: GatewayIntentBits[];
    private client: Client | null = null;
    private guildPromise: Promise<Guild> | null = null;

    constructor(config: Readonly<BridgeConfig>, intents: GatewayIntentBits[]) {
        this.config = config;
        this.intents = intents;
    }

    private async connect(): Promise<Client> {
        if (this.client) {
            return this.client;
        }
        const c = new Client({ intents: this.intents });
        await c.login(this.config.botToken);
        await new Promise((res) => c.once("clientReady", res));
        this.client = c;
        return c;
    }

    private async fetchGuild(): Promise<Guild> {
        const c = await this.connect();
        const g = await c.guilds.fetch(this.config.guildId);
        if (!g) {
            throw new Error(`bridge: guild ${this.config.guildId} not visible to this bot. Invite the bot first`);
        }
        return g;
    }

    async ready(): Promise<Bridge> {
        await this.getGuild();
        return this;
    }

    async getClient(): Promise<Client> {
        return this.connect();
    }

    async getGuild(): Promise<Guild> {
        this.guildPromise ??= this.fetchGuild();
        return this.guildPromise;
    }

    async close(): Promise<void> {
        if (this.client) {
            await this.client.destroy();
            this.client = null;
            this.guildPromise = null;
        }
    }
}

export function createBridge(input: BridgeInput & { intents?: GatewayIntentBits[] | undefined } = {}): Bridge {
    return new DiscordBridge(resolveConfig(input), input.intents ?? DEFAULT_INTENTS);
}
