import { decodePermissions } from "../bridge/permissions-encoder.ts";

function decodePerms(bits: string): { bits: string; names: string[] } {
    return { bits, names: decodePermissions(BigInt(bits)) };
}

function decodeOverwrites(overwriteCache: any): any[] {
    const out: any[] = [];
    if (!overwriteCache) return out;
    for (const o of overwriteCache.values()) {
        out.push({
            targetId: o.id,
            targetType: o.type === 0 ? "role" : "member",
            allow: decodePerms(o.allow.bitfield.toString()),
            deny: decodePerms(o.deny.bitfield.toString()),
        });
    }
    return out;
}

export function extractRolesDetailed(guild: any): any[] {
    return [...guild.roles.cache.values()].map((r: any) => ({
        id: r.id,
        name: r.name,
        color: r.color,
        hexColor: r.hexColor,
        hoist: r.hoist,
        mentionable: r.mentionable,
        position: r.position,
        rawPosition: r.rawPosition,
        managed: r.managed,
        unicodeEmoji: r.unicodeEmoji ?? null,
        iconUrl: r.iconURL?.({ size: 256 }) ?? null,
        tags: r.tags ?? null,
        permissions: decodePerms(r.permissions.bitfield.toString()),
    }));
}

export { decodeOverwrites };
