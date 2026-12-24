import type { BaseInteraction } from "discord.js";
import { createBridge } from "../adapters/bridge.adapter.ts";
import type { BridgeInput } from "../resolvers/setting.resolver.ts";
import type { Bridge } from "../../core/types/bridge.types.ts";
import { getHandler, getHandlerRegistry } from "../../core/registries/button.registry.ts";

function writeEvent(event: Record<string, unknown>): void {
    process.stdout.write(`${JSON.stringify({ ok: true, ...event })}\n`);
}

async function dispatch(interaction: BaseInteraction, bridge: Bridge): Promise<void> {
    if (!interaction.isButton()) {
        return;
    }
    const handler = getHandler(interaction.customId);
    if (!handler) {
        return;
    }
    try {
        await handler.handle({ interaction, bridge, config: {} });
    } catch (err) {
        const detail = err instanceof Error ? (err.stack ?? err.message) : String(err);
        process.stderr.write(`cslisten: handler "${interaction.customId}" threw: ${detail}\n`);
    }
}

export async function startListener(options: BridgeInput = {}) {
    const bridge = createBridge(options);
    const client = await bridge.getClient();
    client.on("interactionCreate", (interaction: BaseInteraction) => dispatch(interaction, bridge));
    const handlers = [...getHandlerRegistry().keys()];
    writeEvent({ event: "listener-started", guildId: bridge.config.guildId, handlers });

    const shutdown = async (signal: string) => {
        writeEvent({ event: "listener-stopping", signal });
        await bridge.close();
        process.exit(0);
    };
    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));

    return { bridge };
}
