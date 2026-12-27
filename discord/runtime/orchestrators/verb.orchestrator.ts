import { parseArgs, requireDeclared, typedFlags } from "../../core/grammars/argument.grammar.ts";
import type { FlagsOf, VerbFlag, VerbModule } from "../../core/types/verb.types.ts";
import type { Bridge } from "../../core/types/bridge.types.ts";
import { loadEnvFile, needsPreview } from "../resolvers/setting.resolver.ts";
import { readFileArguments } from "../readers/argument.reader.ts";
import { emitOk, emitFail } from "../../presentation/writers/result.writer.ts";
import { renderGlobalHelp, renderVerbHelp } from "../../presentation/reporters/help.reporter.ts";
import { buildJsonTree } from "../../core/generators/help.generator.ts";
import { finalizeMutator, readReasonFlag } from "./mutation.orchestrator.ts";

async function loadRegistry() {
    await import("../loaders/verb.loader.ts");
    const { getVerb, getVerbRegistry } = await import("../../core/registries/verb.registry.ts");
    return { getVerb, registry: getVerbRegistry() };
}

const GLOBAL_FLAGS = [
    { name: "json-tree", type: "boolean", description: "print the command tree as JSON" },
    { name: "pretty", type: "boolean", description: "indent the JSON answer" },
    { name: "help", type: "boolean", description: "print help" },
    { name: "token", type: "string", description: "bot token" },
    { name: "guild", type: "string", description: "guild id" },
    { name: "owner", type: "string", description: "owner user id" },
    { name: "posture", type: "string", description: "destructive posture" },
    { name: "apply", type: "boolean", description: "apply the plan" },
    { name: "dry", type: "boolean", description: "plan only, under the yolo posture" },
    { name: "reason", type: "string", description: "audit-log reason" },
] as const satisfies readonly VerbFlag[];

type GlobalFlags = FlagsOf<typeof GLOBAL_FLAGS>;

interface Invocation {
    mod: VerbModule;
    bridge: Bridge;
    verbFlags: FlagsOf<readonly VerbFlag[]>;
    flags: GlobalFlags;
}

function reasonOf(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}

function orFail<T>(read: () => T, code: string): T {
    try {
        return read();
    } catch (err) {
        return emitFail(code, reasonOf(err));
    }
}

async function printTopLevel(flags: GlobalFlags): Promise<never> {
    const { registry } = await loadRegistry();
    if (flags["json-tree"]) {
        emitOk(buildJsonTree(registry), { pretty: Boolean(flags.pretty) });
    } else {
        process.stdout.write(renderGlobalHelp(registry));
    }
    process.exit(0);
}

async function moduleOf(cmdName: string, flags: GlobalFlags): Promise<VerbModule> {
    const { getVerb, registry } = await loadRegistry();
    const mod = getVerb(cmdName);
    if (!mod) {
        return emitFail("E_UNKNOWN_COMMAND", `no such command: ${cmdName}`, { known: [...registry.keys()] });
    }
    if (flags.help) {
        process.stdout.write(renderVerbHelp(mod));
        process.exit(0);
    }
    return mod;
}

async function runRead({ mod, bridge, verbFlags, flags }: Invocation): Promise<void> {
    if (!mod.run) {
        return emitFail("E_VERB_SHAPE", `read-only verb ${mod.meta.name} must export run()`);
    }
    const data = await mod.run({ bridge, flags: verbFlags });
    emitOk(data, { pretty: Boolean(flags.pretty) });
}

async function runMutator({ mod, bridge, verbFlags, flags }: Invocation): Promise<void> {
    if (typeof mod.plan !== "function" || typeof mod.apply !== "function") {
        return emitFail("E_VERB_SHAPE", `mutator ${mod.meta.name} must export both plan() and apply()`);
    }
    const plan = await mod.plan({ bridge, flags: verbFlags });
    const shouldApply = flags.apply === true || (!needsPreview(bridge.config) && flags.dry !== true);
    if (!shouldApply) {
        emitOk({ dryRun: true, plan }, { pretty: Boolean(flags.pretty) });
        return;
    }
    const result = await mod.apply({ bridge, plan, flags: verbFlags });
    const reason = readReasonFlag(flags.reason);
    const { journaled, audit } = await finalizeMutator({ bridge, verbName: mod.meta.name, plan, result, reason });
    emitOk({ dryRun: false, plan, result: result.result, journaled, audit }, { pretty: Boolean(flags.pretty) });
}

async function execute(invocation: Invocation): Promise<void> {
    try {
        await (invocation.mod.meta.destructive ? runMutator(invocation) : runRead(invocation));
    } catch (err) {
        emitFail("E_RUNTIME", reasonOf(err), { stack: err instanceof Error ? (err.stack ?? null) : null });
    } finally {
        await invocation.bridge.close();
    }
}

export async function dispatch(argv: string[]) {
    const parsed = parseArgs(argv);
    const raw = readFileArguments(parsed.flags);
    const flags = orFail(() => typedFlags(GLOBAL_FLAGS, raw), "E_ARGS");
    const [cmdName, ...stray] = parsed.positional;
    if (!cmdName) {
        return printTopLevel(flags);
    }
    if (stray.length > 0) {
        return emitFail("E_ARGS", `no such argument: ${stray.join(", ")}`);
    }
    loadEnvFile();
    const mod = await moduleOf(cmdName, flags);
    const declared = mod.meta.flags ?? [];
    orFail(() => requireDeclared([...GLOBAL_FLAGS, ...declared], raw), "E_ARGS");
    const verbFlags = orFail(() => typedFlags(declared, raw), "E_ARGS");
    const { createBridge } = await import("../adapters/bridge.adapter.ts");
    const input = { botToken: flags.token, guildId: flags.guild, ownerUserId: flags.owner, posture: flags.posture };
    const bridge = orFail(() => createBridge(input), "E_CONFIG");
    await execute({ mod, bridge, verbFlags, flags });
}
