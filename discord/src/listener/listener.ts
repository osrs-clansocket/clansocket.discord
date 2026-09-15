import { readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { createBridge } from "../bridge/create-bridge.ts";
import { getHandler, getHandlerRegistry } from "../bridge/handler-registry.ts";

async function loadHandlers() {
    const here = dirname(fileURLToPath(import.meta.url));
    const handlersDir = join(here, "handlers");
    const files = readdirSync(handlersDir).filter((f) => f.endsWith("-handler.ts"));
    for (const file of files) {
        await import(pathToFileURL(join(handlersDir, file)).href);
    }
}

export async function startListener(options: Record<string, any> = {}) {
    await loadHandlers();
    const bridge = createBridge(options);
    const client = await bridge.getClient();

    client.on("interactionCreate", async (interaction: any) => {
        if (!interaction.isButton?.()) return;
        const handler = getHandler(interaction.customId);
        if (!handler) return;
        try {
            await handler.handle({ interaction, bridge, config: {} });
        } catch (err: any) {
            process.stderr.write(`csd-listener: handler "${interaction.customId}" threw: ${err?.stack ?? err}\n`);
        }
    });

    process.stdout.write(
        JSON.stringify({
            ok: true,
            event: "listener-started",
            guildId: bridge.config.guildId,
            handlers: [...getHandlerRegistry().keys()],
        }) + "\n",
    );

    const shutdown = async (signal: string) => {
        process.stdout.write(JSON.stringify({ ok: true, event: "listener-stopping", signal }) + "\n");
        await bridge.close();
        process.exit(0);
    };
    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));

    return { bridge };
}
