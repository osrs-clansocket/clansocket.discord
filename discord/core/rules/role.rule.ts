import type { Role, RoleEditOptions } from "discord.js";
import { FieldEdit, isPresent } from "./difference.rule.ts";
import type { RoleOverwrite } from "./permission.rule.ts";
import { isHexColor } from "../predicates/colour.predicate.ts";
import type { StateRole } from "../types/guild.types.ts";
import type { AuditRole } from "../types/audit.types.ts";
import type { RoleEdit } from "../types/difference.types.ts";

const MOD_KEYWORDS = ["admin", "moderator", "mod", "staff", "owner", "founder", "management", "deputy", "trial"];
const BOT_META_SUBSTRINGS = ["bot", "bots", "3rd party"];

export interface RoleEditFlags {
    name?: string | undefined;
    color?: string | undefined;
    perms?: string | undefined;
    hoist?: boolean | undefined;
    mentionable?: boolean | undefined;
}

export function isKnownModRole(name: string): boolean {
    const lower = name.toLowerCase();
    return MOD_KEYWORDS.some((k) => lower.includes(k));
}

export function isBotMetaRole(name: string): boolean {
    const lower = name.toLowerCase();
    return BOT_META_SUBSTRINGS.some((s) => lower.includes(s));
}

export function isOwnerRole(role: AuditRole, guildName: string, maxPosition: number): boolean {
    if (role.name.toLowerCase() === guildName.toLowerCase()) {
        return true;
    }
    return role.position === maxPosition && role.permissions.names.includes("Administrator");
}

export function maxNonManagedPosition(roles: Pick<StateRole, "managed" | "name" | "position">[]): number {
    return Math.max(0, ...roles.filter((r) => !r.managed && r.name !== "@everyone").map((r) => r.position));
}

export function diffRole(flags: RoleEditFlags, role: Role, encode: (perms: string) => bigint): FieldEdit<RoleEdit> {
    const edit = new FieldEdit<RoleEdit>();
    edit.field("name", flags.name, role.name);
    edit.field("color", flags.color, role.hexColor);
    if (isPresent(flags.perms)) {
        edit.field("permissions", encode(flags.perms).toString(), role.permissions.bitfield.toString(), "perms");
    }
    edit.field("hoist", flags.hoist, role.hoist);
    edit.field("mentionable", flags.mentionable, role.mentionable);
    return edit;
}

export interface FormerRole {
    name: string;
    color: string;
    permsBits: string;
    hoist: boolean;
    mentionable: boolean;
    position: number;
    overwrites: RoleOverwrite[];
}

export function roleRecreationOf(former: FormerRole) {
    const { name, color, permsBits: perms, hoist, mentionable, position } = former;
    const overwrites = former.overwrites.length > 0 ? JSON.stringify(former.overwrites) : undefined;
    return { verb: "role:create", args: { name, color, perms, hoist, mentionable, position, overwrites } };
}

export function hexColorOf(color: string | null | undefined): `#${string}` | undefined {
    if (!color) {
        return undefined;
    }
    if (!isHexColor(color)) {
        throw new Error(`--color must be #RRGGBB, got "${color}"`);
    }
    return color;
}

export function roleEditOptions(changes: Partial<RoleEdit>): RoleEditOptions {
    const { color, permissions, ...rest } = changes;
    const hex = hexColorOf(color);
    return {
        ...rest,
        ...(hex === undefined ? {} : { colors: { primaryColor: hex } }),
        ...(permissions === undefined ? {} : { permissions: BigInt(permissions) }),
    };
}
