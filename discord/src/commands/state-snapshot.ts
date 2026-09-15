import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fetchCurrentState } from "../applier/state-fetcher.ts";
import { stateToConfig } from "../applier/state-to-config.ts";
import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "state:snapshot",
        summary: "snapshot live guild state to a preset-shaped JSON config",
        destructive: false,
        flags: [
            { name: "out", type: "string", required: true, description: "output path for snapshot JSON" },
            { name: "mode", type: "string", description: "config mode: preset (default) or patch" },
            { name: "portable", type: "boolean", description: "omit discord ids (snapshot is portable across guilds)" },
            { name: "skipOverwrites", type: "boolean", description: "omit permission overwrites from snapshot" },
        ],
        examples: ["csd state:snapshot --out backup.json", "csd state:snapshot --out preset.json --portable"],
    },
    async run({ bridge, flags }) {
        if (!flags.out) throw new Error("state:snapshot requires --out <path>");
        const state = await fetchCurrentState(bridge);
        const mode = flags.mode === "patch" ? "patch" : "preset";
        const config = stateToConfig(state, {
            mode,
            includeIds: !flags.portable,
            includeOverwrites: !flags.skipOverwrites,
        });
        const path = resolve(process.cwd(), flags.out);
        writeFileSync(path, JSON.stringify(config, null, 2) + "\n", "utf8");
        return {
            writtenTo: path,
            mode,
            counts: {
                roles: config.roles.length,
                categories: config.categories.length,
                rootChannels: config.rootChannels.length,
                permissions: config.permissions.length,
                webhooks: config.webhooks.length,
            },
        };
    },
});
