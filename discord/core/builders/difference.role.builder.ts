import { isPresent, roleDiff } from "../rules/difference.rule.ts";
import { findById } from "../resolvers/reference.resolver.ts";
import type { Diff, RoleCreate, RolePosition } from "../types/difference.types.ts";
import type { ConfigRole, GuildConfig, RefMap } from "../types/preset.types.ts";
import type { GuildState, StateRole } from "../types/guild.types.ts";

function buildRoleCreate(r: ConfigRole): RoleCreate {
    return {
        ref: r.ref,
        name: r.name,
        color: r.color ?? null,
        perms: r.perms ?? null,
        hoist: Boolean(r.hoist),
        mentionable: Boolean(r.mentionable),
        position: r.position ?? null,
    };
}

function buildRolePosition(r: ConfigRole, current: StateRole): RolePosition | null {
    if (!isPresent(r.position) || r.position === current.position) {
        return null;
    }
    return { id: current.id, ref: r.ref, name: r.name, newPosition: r.position, currentPosition: current.position };
}

export function computeRolesDiff(config: GuildConfig, state: GuildState, refMap: RefMap, diff: Diff): void {
    for (const r of config.roles ?? []) {
        const current = findById(state.roles, refMap.roles[r.ref]);
        if (!current) {
            diff.roles.create.push(buildRoleCreate(r));
            continue;
        }
        const changes = roleDiff(r, current);
        if (Object.keys(changes).length > 0) {
            diff.roles.update.push({ id: current.id, ref: r.ref, name: r.name, changes });
        }
        const positionEntry = buildRolePosition(r, current);
        if (positionEntry) {
            diff.roles.position.push(positionEntry);
        }
    }
}
