import { Collection } from "discord.js";
import { describe, expect, it } from "vitest";
import { categoryCreate, categoryDelete } from "../commands/category.command.ts";

type Deleted = Parameters<NonNullable<typeof categoryDelete.apply>>[0];
type Created = Parameters<NonNullable<typeof categoryCreate.apply>>[0];

const NONE = BigInt(0);
const VIEW_CHANNEL = BigInt("0x0000000000000400");
const CATEGORY_TYPE = 4;
const UNKNOWN_CHANNEL = 10_003;
const MISSING_ACCESS = 50_001;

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
    const config = { posture: "strict" };
    return { bridge: { config, getGuild: async () => Promise.resolve({ channels }) }, created };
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

const cascadeWith = function cascadeWith(code: number, deletes = "KEPT,LOST", posture = "strict") {
    const deleted: string[] = [];
    const placed = (id: string) => ({ delete: async () => Promise.resolve(deleted.push(id)), id, name: id });
    const fetch = async (id: string) =>
        id === "LOST" ? Promise.reject(Object.assign(new Error("refused"), { code })) : Promise.resolve(placed(id));
    const bridge = { config: { posture }, getGuild: async () => Promise.resolve({ channels: { fetch } }) };
    const children = ["KEPT", "LOST"].map((id) => ({ id, name: id.toLowerCase() }));
    const plan = { cascade: true, childCount: 2, children, id: "C1", name: "staff", position: 2, rights: [] };
    const run = categoryDelete.apply?.({ bridge, flags: { deletes }, plan } as unknown as Deleted);
    return { deleted, run };
};

describe("the deletion of a category with its children", () => {
    it("passes over a child that is gone and counts the ones it deleted", async () => {
        const { deleted, run } = cascadeWith(UNKNOWN_CHANNEL);
        expect((await run)?.result).toMatchObject({ childrenDeleted: 1 });
        expect(deleted).toEqual(["KEPT", "C1"]);
    });

    it("keeps the category while a child cannot be read, and names the ones already gone", async () => {
        const { deleted, run } = cascadeWith(MISSING_ACCESS);
        await expect(run).rejects.toThrow("refused. Channels already deleted: #kept (KEPT)");
        expect(deleted).toEqual(["KEPT"]);
    });

    it("deletes nothing when the preview did not name each child", async () => {
        const { deleted, run } = cascadeWith(UNKNOWN_CHANNEL, "KEPT");
        await expect(run).rejects.toThrow("#lost (LOST)");
        expect(deleted).toEqual([]);
    });

    it("needs no name under the yolo posture", async () => {
        const { deleted, run } = cascadeWith(UNKNOWN_CHANNEL, "", "yolo");
        await run;
        expect(deleted).toEqual(["KEPT", "C1"]);
    });
});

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
