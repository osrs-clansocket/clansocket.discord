import { findById, roleDiff } from "./diff-helpers.ts";

function isPresent(v: any): boolean {
    return v !== undefined && v !== null;
}

function buildRoleCreate(r: any): any {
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

function buildRolePosition(r: any, current: any): any | null {
    if (!isPresent(r.position) || r.position === current.position) return null;
    return {
        id: current.id,
        ref: r.ref,
        name: r.name,
        newPosition: r.position,
        currentPosition: current.position,
    };
}

export function computeRolesDiff(config: any, state: any, refMap: any, diff: any): void {
    if (!Array.isArray(config.roles)) return;
    for (const r of config.roles) {
        const id = refMap.roles[r.ref];
        const current = findById(state.roles, id);
        if (!current) {
            diff.roles.create.push(buildRoleCreate(r));
            continue;
        }
        const changes = roleDiff(r, current);
        if (Object.keys(changes).length > 0) {
            diff.roles.update.push({ id: current.id, ref: r.ref, name: r.name, changes });
        }
        const positionEntry = buildRolePosition(r, current);
        if (positionEntry) diff.roles.position.push(positionEntry);
    }
}
