import { OverwriteType, type Guild, type PermissionOverwriteManager } from "discord.js";
import { decodePermissions } from "../converters/permission.converter.ts";
import type { CaptureOverwrite, DecodedPerms } from "../types/audit.types.ts";

const ROLE_ICON_SIZE = 256;

function decodePerms(bits: string): DecodedPerms {
    return { bits, names: decodePermissions(BigInt(bits)) };
}

function decodeOverwrites(overwrites: PermissionOverwriteManager | undefined): CaptureOverwrite[] {
    if (!overwrites) {
        return [];
    }
    return [...overwrites.cache.values()].map((o) => ({
        targetId: o.id,
        targetType: o.type === OverwriteType.Role ? "role" : "member",
        allow: decodePerms(o.allow.bitfield.toString()),
        deny: decodePerms(o.deny.bitfield.toString()),
    }));
}

export function extractRolesDetailed(guild: Guild) {
    return [...guild.roles.cache.values()].map((r) => ({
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
        iconUrl: r.iconURL({ size: ROLE_ICON_SIZE }) ?? null,
        tags: r.tags ?? null,
        permissions: decodePerms(r.permissions.bitfield.toString()),
    }));
}

export { decodeOverwrites };
