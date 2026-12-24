export { createBridge } from "../adapters/bridge.adapter.ts";
export { resolveConfig, VALID_POSTURES } from "../resolvers/setting.resolver.ts";
export {
    encodePermissions,
    decodePermissions,
    listPermissionNames,
} from "../../core/converters/permission.converter.ts";
export { journalAppend, readJournal, readLastUndoable, journalLocation } from "../storage/journal.storage.ts";
export { auditPost } from "../writers/audit.writer.ts";
export type { AuditPayload } from "../../core/types/audit.types.ts";
export { readRefs, writeRefs, refsLocation } from "../storage/reference.storage.ts";
export { pruneRefs } from "../../core/rules/reference.rule.ts";
export { lastUndoable } from "../../core/rules/journal.rule.ts";
export type { RefMap, Mode, Policy, Orphan, PatchEntryMarker } from "../../core/types/preset.types.ts";
export { defineVerb, getVerb, listVerbs, getVerbRegistry } from "../../core/registries/verb.registry.ts";
export { defineHandler, getHandler, listHandlers, getHandlerRegistry } from "../../core/registries/button.registry.ts";
export type {
    VerbModule,
    VerbMeta,
    VerbFlag,
    VerbContext,
    VerbApplyContext,
    VerbApplyResult,
} from "../../core/types/verb.types.ts";
export type { HandlerModule, HandlerMeta, HandlerContext, HandlerResult } from "../../core/types/button.types.ts";

export async function loadVerbs(): Promise<void> {
    await import("../loaders/verb.loader.ts");
}
