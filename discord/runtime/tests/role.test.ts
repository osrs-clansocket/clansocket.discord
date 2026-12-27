import { Collection } from "discord.js";
import { describe, expect, it } from "vitest";
import { roleCreate, roleDelete } from "../commands/role.command.ts";
import { applyRoleCreates } from "../orchestrators/difference.role.orchestrator.ts";
import { roleEditOptions } from "../../core/rules/role.rule.ts";
import type { ExecutorContext } from "../../core/types/difference.types.ts";

type Deleted = Parameters<NonNullable<typeof roleDelete.apply>>[0];
type Created = Parameters<NonNullable<typeof roleCreate.apply>>[0];

const NONE = BigInt(0);
const VIEW_CHANNEL = BigInt("0x0000000000000400");
const PLACE = 7;
const DENIED = { allow: { bitfield: NONE }, deny: { bitfield: VIEW_CHANNEL }, id: "R1", type: 0 };

interface Refusals {
    position?: boolean;
    channel?: string;
}

const roleWith = (placed: number[], isRefused: boolean) => ({
    delete: async () => Promise.resolve(),
    hexColor: "#112233",
    hoist: true,
    id: "R1",
    mentionable: false,
    name: "muted",
    permissions: { bitfield: NONE },
    position: PLACE,
    setPosition: async (position: number) => {
        await Promise.resolve();
        if (isRefused) {
            throw new Error("too high");
        }
        placed.push(position);
    },
});

const channelOf = (id: string, held: object[]) => ({
    id,
    isThread: () => false,
    permissionOverwrites: { cache: new Map(held.map((one) => ["R1", one])) },
});

const guildWith = function guildWith(role: ReturnType<typeof roleWith>, members: number, made: unknown[]) {
    const channels = new Collection([
        ["CH1", channelOf("CH1", [DENIED])],
        ["CH2", channelOf("CH2", [])],
        ["CH3", channelOf("CH3", [DENIED])],
    ]);
    const holder = { roles: { cache: new Map([["R1", role]]) } };
    const held = Array.from({ length: members }, (_member, at) => [String(at), holder] as const);
    return {
        channels: { cache: channels, fetch: async () => Promise.resolve(channels) },
        members: { cache: new Collection(held), fetch: async () => Promise.resolve() },
        roles: {
            create: async (options: unknown) => {
                made.push(options);
                return await Promise.resolve({ ...role, id: "R2" });
            },
            fetch: async () => Promise.resolve(role),
        },
    };
};

const serverWith = function serverWith(members: number, refusals: Refusals = {}) {
    const placed: number[] = [];
    const sent: { body: unknown; route: string }[] = [];
    const made: unknown[] = [];
    const guild = guildWith(roleWith(placed, refusals.position === true), members, made);
    const put = async (route: string, { body }: { body: unknown }) => {
        await Promise.resolve();
        if (refusals.channel !== undefined && route.includes(refusals.channel)) {
            throw new Error("missing access");
        }
        sent.push({ body, route });
    };
    const bridge = {
        getClient: async () => Promise.resolve({ rest: { put } }),
        getGuild: async () => Promise.resolve(guild),
    };
    return { bridge, made, placed, sent };
};

const deleted = async function deleted(bridge: object) {
    const removal = { bridge, flags: { id: "R1" } } as unknown as Deleted;
    const plan = await roleDelete.plan?.(removal);
    return await roleDelete.apply?.({ ...removal, plan } as unknown as Deleted);
};

const undone = async function undone(bridge: object) {
    const inverse = (await deleted(bridge))?.inverse;
    const creation = { bridge, flags: JSON.parse(JSON.stringify(inverse?.args)) } as unknown as Created;
    const plan = await roleCreate.plan?.(creation);
    return await roleCreate.apply?.({ ...creation, plan } as unknown as Created);
};

describe("the undo of a deleted role", () => {
    it("gives it back its place and its rights in each channel that named it", async () => {
        const { bridge, placed, sent } = serverWith(0);
        const again = await undone(bridge);
        const body = { allow: "0", deny: String(VIEW_CHANNEL), type: 0 };
        expect(placed).toEqual([PLACE]);
        expect(sent).toEqual([
            { body, route: "/channels/CH1/permissions/R2" },
            { body, route: "/channels/CH3/permissions/R2" },
        ]);
        expect(again?.result).toMatchObject({ missed: [] });
    });

    it("names each part Discord refused and keeps its own opposite", async () => {
        const { bridge, sent } = serverWith(0, { channel: "CH1", position: true });
        const again = await undone(bridge);
        expect(sent).toHaveLength(1);
        expect(again?.result).toMatchObject({
            missed: ["position: too high", "rights in channel CH1: missing access"],
        });
        expect(again?.inverse).toEqual({ args: { id: "R2" }, verb: "role:delete" });
    });
});

describe("the undo of a role with members", () => {
    it("does not exist for a role a member had", async () => {
        const { bridge } = serverWith(1);
        expect((await deleted(bridge))?.inverse).toBeNull();
    });
});

describe("the colour of a role", () => {
    it("reaches the server as its primary colour, and an edit without one names none", () => {
        expect(roleEditOptions({ color: "#ED4245", name: "Mod" })).toEqual({
            colors: { primaryColor: "#ED4245" },
            name: "Mod",
        });
        expect(roleEditOptions({ hoist: true })).toEqual({ hoist: true });
        expect(() => roleEditOptions({ color: "red" })).toThrow("--color must be");
    });

    it("returns with a deleted role", async () => {
        const { bridge, made } = serverWith(0);
        await undone(bridge);
        expect(made).toMatchObject([{ colors: { primaryColor: "#112233" }, name: "muted" }]);
    });
});

describe("a role a run creates", () => {
    it("is held in the refs, and each part it lacks is an error of the run", async () => {
        const errors: { label: string; message: string }[] = [];
        const refMap = { categories: {}, channels: {}, roles: {}, webhooks: {} };
        const stub = {
            diff: { roles: { create: [{ name: "Mod", perms: null, ref: "mod" }], position: [], update: [] } },
            errors,
            refMap,
            run: async () => Promise.resolve({ result: { id: "R9", missed: ["position: too high"] } }),
        };
        await applyRoleCreates(stub as unknown as ExecutorContext);
        expect(refMap.roles).toEqual({ mod: "R9" });
        expect(errors).toEqual([{ label: "role.create:mod", message: "position: too high", verb: "role:create" }]);
    });
});
