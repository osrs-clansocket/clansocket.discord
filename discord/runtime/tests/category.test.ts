import { Collection } from "discord.js";
import { describe, expect, it } from "vitest";
import { categoryCreate, categoryDelete } from "../commands/category.command.ts";

type Deleted = Parameters<NonNullable<typeof categoryDelete.apply>>[0];
type Created = Parameters<NonNullable<typeof categoryCreate.apply>>[0];

const NONE = BigInt(0);
const VIEW_CHANNEL = BigInt("0x0000000000000400");
const CATEGORY_TYPE = 4;

const HIDDEN = { allow: { bitfield: NONE }, deny: { bitfield: VIEW_CHANNEL }, id: "R1", type: 0 };

const bridgeWith = function bridgeWith(overwrites: object[]) {
    const created: object[] = [];
    const category = {
        delete: async () => Promise.resolve(),
        id: "C1",
        isThread: () => false,
        name: "staff",
        parentId: null,
        permissionOverwrites: { cache: new Map(overwrites.map((held, at) => [at, held])) },
        rawPosition: 2,
        type: CATEGORY_TYPE,
    };
    const channels = {
        cache: new Collection(),
        create: async (options: object) => {
            await Promise.resolve();
            created.push(options);
            return category;
        },
        fetch: async () => Promise.resolve(category),
    };
    return { bridge: { getGuild: async () => Promise.resolve({ channels }) }, created };
};

const deleteThenUndo = async function deleteThenUndo(overwrites: object[]) {
    const { bridge, created } = bridgeWith(overwrites);
    const removal = { bridge, flags: { id: "C1" } } as unknown as Deleted;
    const plan = await categoryDelete.plan?.(removal);
    const deleted = await categoryDelete.apply?.({ ...removal, plan } as unknown as Deleted);
    const flags = JSON.parse(JSON.stringify(deleted?.inverse?.args));
    const creation = { bridge, flags } as unknown as Created;
    const again = await categoryCreate.plan?.(creation);
    await categoryCreate.apply?.({ ...creation, plan: again } as unknown as Created);
    return created;
};

describe("the undo of a deleted category", () => {
    it("creates it with the rights it had", async () => {
        expect(await deleteThenUndo([HIDDEN])).toEqual([
            {
                name: "staff",
                permissionOverwrites: [{ allow: NONE, deny: VIEW_CHANNEL, id: "R1", type: 0 }],
                position: 2,
                type: CATEGORY_TYPE,
            },
        ]);
    });

    it("sends no rights for a category that had none", async () => {
        expect(await deleteThenUndo([])).toEqual([{ name: "staff", position: 2, type: CATEGORY_TYPE }]);
    });
});
