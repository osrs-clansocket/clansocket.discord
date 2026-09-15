import { config as loadDotenv } from "dotenv";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "./arg-parser.ts";
import { emitOk, emitFail } from "./output-formatter.ts";
import { renderGlobalHelp, renderVerbHelp, buildJsonTree } from "./help-renderer.ts";
import { finalizeMutator, readReasonFlag } from "./mutator-finalizer.ts";

async function loadRegistry() {
    await import("../commands/_barrel.ts");
    const { getVerb, getVerbRegistry } = await import("../bridge/verb-registry.ts");
    return { getVerb, registry: getVerbRegistry() };
}

export async function dispatch(argv: string[]) {
    const { positional, flags } = parseArgs(argv);
    const cmdName = positional[0];

    if (!cmdName && flags["json-tree"]) {
        const { registry } = await loadRegistry();
        emitOk(buildJsonTree(registry), { pretty: Boolean(flags.pretty) });
        process.exit(0);
    }

    if (!cmdName || (flags.help && !cmdName)) {
        const { registry } = await loadRegistry();
        process.stdout.write(renderGlobalHelp(registry));
        process.exit(0);
    }

    const envPath = resolve(process.cwd(), ".env");
    if (existsSync(envPath)) loadDotenv({ path: envPath });

    const { getVerb, registry } = await loadRegistry();
    const mod = getVerb(cmdName);
    if (!mod) {
        emitFail("E_UNKNOWN_COMMAND", `no such command: ${cmdName}`, { known: [...registry.keys()] });
        return;
    }

    if (flags.help) {
        process.stdout.write(renderVerbHelp(mod));
        process.exit(0);
    }

    const { createBridge } = await import("../bridge/create-bridge.ts");
    let bridge;
    try {
        bridge = createBridge({
            botToken: typeof flags.token === "string" ? flags.token : undefined,
            guildId: typeof flags.guild === "string" ? flags.guild : undefined,
            ownerUserId: typeof flags.owner === "string" ? flags.owner : undefined,
            posture: typeof flags.posture === "string" ? flags.posture : undefined,
        });
    } catch (err: any) {
        emitFail("E_CONFIG", err.message);
        return;
    }

    try {
        if (!mod.meta.destructive) {
            if (!mod.run) {
                emitFail("E_VERB_SHAPE", `read-only verb ${mod.meta.name} must export run()`);
                return;
            }
            const data = await mod.run({ bridge, flags, positional: positional.slice(1) });
            emitOk(data, { pretty: Boolean(flags.pretty) });
            return;
        }

        if (typeof mod.plan !== "function" || typeof mod.apply !== "function") {
            emitFail("E_VERB_SHAPE", `mutator ${mod.meta.name} must export both plan() and apply()`);
            return;
        }

        const plan = await mod.plan({ bridge, flags, positional: positional.slice(1) });
        const shouldApply = flags.apply === true || (bridge.config.posture === "yolo" && flags.dry !== true);

        if (!shouldApply) {
            emitOk({ dryRun: true, plan }, { pretty: Boolean(flags.pretty) });
            return;
        }

        const result = await mod.apply({ bridge, plan, flags });
        const reason = readReasonFlag(flags);
        const { journaled, audit } = await finalizeMutator({
            bridge,
            verbName: mod.meta.name,
            plan,
            result,
            reason,
        });
        emitOk({ dryRun: false, plan, result: result.result, journaled, audit }, { pretty: Boolean(flags.pretty) });
    } catch (err: any) {
        emitFail("E_RUNTIME", err?.message ?? String(err), { stack: err?.stack ?? null });
    } finally {
        await bridge.close();
    }
}
