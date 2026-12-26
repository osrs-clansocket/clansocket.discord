import { OverwriteType } from "discord.js";
import { encodePermissions } from "../converters/permission.converter.ts";
import type { StateOverwrite } from "../types/guild.types.ts";

const FIELDS = ["targetId", "targetType", "allowBits", "denyBits"] as const;
const ROLE_FIELDS = ["channelId", "allowBits", "denyBits"] as const;
const TARGETS: ReadonlySet<unknown> = new Set(["role", "member"]);

export interface RoleOverwrite {
    channelId: string;
    allowBits: string;
    denyBits: string;
}

function textFieldsOf(value: unknown, fields: readonly string[]): Map<string, unknown> | null {
    if (typeof value !== "object" || value === null) {
        return null;
    }
    const held = new Map<string, unknown>(Object.entries(value));
    return fields.every((field) => typeof held.get(field) === "string") ? held : null;
}

function isRight(value: unknown): value is StateOverwrite {
    return TARGETS.has(textFieldsOf(value, FIELDS)?.get("targetType"));
}

export function rightsOf(text: string): StateOverwrite[] {
    const read: unknown = JSON.parse(text);
    if (!Array.isArray(read) || !read.every(isRight)) {
        throw new Error(`--rights must be a JSON array of {${FIELDS.join(", ")}}`);
    }
    return read;
}

function isRoleOverwrite(value: unknown): value is RoleOverwrite {
    return textFieldsOf(value, ROLE_FIELDS) !== null;
}

export function roleOverwritesOf(text: string): RoleOverwrite[] {
    const read: unknown = JSON.parse(text);
    if (!Array.isArray(read) || !read.every(isRoleOverwrite)) {
        throw new Error(`--overwrites must be a JSON array of {${ROLE_FIELDS.join(", ")}}`);
    }
    return read;
}

export function exactRights(category: StateOverwrite[], own: StateOverwrite[]): StateOverwrite[] {
    const held = new Set(own.map((right) => right.targetId));
    const absent = category.filter((right) => !held.has(right.targetId));
    return [...own, ...absent.map((right) => ({ ...right, allowBits: "0", denyBits: "0" }))];
}

export function creationRights(category: StateOverwrite[], own: StateOverwrite[]) {
    const merged = new Map([...category, ...own].map((right) => [right.targetId, right]));
    return [...merged.values()].map((right) => ({
        id: right.targetId,
        type: right.targetType === "role" ? OverwriteType.Role : OverwriteType.Member,
        allow: encodePermissions(right.allowBits),
        deny: encodePermissions(right.denyBits),
    }));
}
