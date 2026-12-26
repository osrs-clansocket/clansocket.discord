import { OverwriteType, type Role } from "discord.js";
import { encodePermissions } from "../../core/converters/permission.converter.ts";
import type { Bridge } from "../../core/types/bridge.types.ts";
import type { RoleOverwrite } from "../../core/rules/permission.rule.ts";

export interface RolePlacement {
    position: number | null;
    overwrites: RoleOverwrite[];
}

async function missedBy(part: string, step: () => Promise<unknown>): Promise<string[]> {
    try {
        await step();
        return [];
    } catch (error) {
        return [`${part}: ${error instanceof Error ? error.message : String(error)}`];
    }
}

export async function placeRole(bridge: Bridge, role: Role, placement: RolePlacement): Promise<string[]> {
    const { position, overwrites } = placement;
    const missed = position ? await missedBy("position", async () => await role.setPosition(position)) : [];
    const client = await bridge.getClient();
    for (const held of overwrites) {
        const body = {
            type: OverwriteType.Role,
            allow: encodePermissions(held.allowBits).toString(),
            deny: encodePermissions(held.denyBits).toString(),
        };
        const step = async () => await client.rest.put(`/channels/${held.channelId}/permissions/${role.id}`, { body });
        missed.push(...(await missedBy(`rights in channel ${held.channelId}`, step)));
    }
    return missed;
}
