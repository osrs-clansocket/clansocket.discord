import { SnowflakeUtil } from "discord.js";
import { describe, expect, it } from "vitest";
import { channelClean, messagePurge } from "../commands/message.purge.command.ts";

type Purged = Parameters<NonNullable<typeof messagePurge.apply>>[0];
type Cleaned = Parameters<NonNullable<typeof channelClean.apply>>[0];

const MINUTE_MS = 60_000;
const AUTHOR = "A1";

interface Asked {
    limit: number;
    before?: string;
}

const idAt = (minutesAgo: number) =>
    String(SnowflakeUtil.generate({ timestamp: Date.now() - minutesAgo * MINUTE_MS, increment: BigInt(minutesAgo) }));

const OLDEST_MINUTES = 40;
const FIRST_MINUTES = 30;
const SECOND_MINUTES = 20;
const LATEST_MINUTES = 10;

const planted = (ids: string[], posture = "strict", others: string[] = []) => {
    const held = new Set(ids);
    const messageOf = (id: string) => ({
        id,
        author: { id: others.includes(id) ? "A2" : AUTHOR },
        delete: async () => Promise.resolve(held.delete(id)),
    });
    const fetch = async ({ limit, before }: Asked) => {
        const older = [...held].filter((id) => before === undefined || BigInt(id) < BigInt(before));
        const page = older.sort((a, b) => (BigInt(a) < BigInt(b) ? 1 : -1)).slice(0, limit);
        return Promise.resolve(new Map(page.map((id) => [id, messageOf(id)])));
    };
    const bulkDelete = async (gone: (string | { id: string })[]) => {
        for (const one of gone) {
            held.delete(typeof one === "string" ? one : one.id);
        }
        return Promise.resolve();
    };
    const channel = { id: "C1", name: "news", isTextBased: () => true, messages: { fetch }, bulkDelete };
    const guild = { channels: { fetch: async () => Promise.resolve(channel) } };
    return { held, bridge: { config: { posture }, getGuild: async () => Promise.resolve(guild) } };
};

type Bridge = ReturnType<typeof planted>["bridge"];

const purge = async (bridge: Bridge, flags: Record<string, unknown>) => {
    const call = { bridge, flags: { channel: "C1", ...flags } };
    const plan = await messagePurge.plan?.(call as unknown as Purged);
    return { plan, apply: async () => messagePurge.apply?.({ ...call, plan } as unknown as Purged) };
};

const clean = async (bridge: Bridge, flags: Record<string, unknown>) => {
    const call = { bridge, flags: { channel: "C1", ...flags } };
    const plan = await channelClean.plan?.(call as unknown as Cleaned);
    return { plan, apply: async () => channelClean.apply?.({ ...call, plan } as unknown as Cleaned) };
};

describe("a purge of messages", () => {
    it("deletes the previewed messages and keeps a later and an older one", async () => {
        const older = idAt(OLDEST_MINUTES);
        const [first, second, later] = [idAt(FIRST_MINUTES), idAt(SECOND_MINUTES), idAt(LATEST_MINUTES)];
        const { held, bridge } = planted([older, first, second]);
        const { plan } = await purge(bridge, { count: 2 });
        expect(plan?.targetIds).toEqual([second, first]);
        held.add(later);
        held.delete(second);
        await (await purge(bridge, { count: 2, deletes: plan?.deletes })).apply();
        expect([...held]).toEqual([older, later]);
    });

    it("keeps another author's message when the apply leaves the author out", async () => {
        const [first, others, last] = [idAt(FIRST_MINUTES), idAt(SECOND_MINUTES), idAt(LATEST_MINUTES)];
        const { held, bridge } = planted([first, others, last], "strict", [others]);
        const { plan } = await purge(bridge, { user: AUTHOR });
        expect(plan?.targetIds).toEqual([last, first]);
        await (await purge(bridge, { deletes: plan?.deletes })).apply();
        expect([...held]).toEqual([others]);
    });
});

describe("a purge without a full preview", () => {
    it("is refused without the ids of the preview", async () => {
        const { held, bridge } = planted([idAt(LATEST_MINUTES)]);
        await expect((await purge(bridge, {})).apply()).rejects.toThrow("pass --deletes");
        expect(held.size).toBe(1);
    });

    it("refuses a word that is no message id", async () => {
        const flags = { deletes: `${idAt(LATEST_MINUTES)},latest` };
        await expect(purge(planted([]).bridge, flags)).rejects.toThrow("--deletes takes a message id: latest");
    });

    it("goes without a preview under the yolo posture", async () => {
        const { held, bridge } = planted([idAt(LATEST_MINUTES)], "yolo");
        await (await purge(bridge, {})).apply();
        expect(held.size).toBe(0);
    });

    it("changes nothing in an empty channel", async () => {
        const done = await (await purge(planted([]).bridge, {})).apply();
        expect(done?.result).toMatchObject({ deleted: 0 });
    });
});

describe("a clean of a channel", () => {
    it("deletes each message up to the previewed one and keeps a later one", async () => {
        const { held, bridge } = planted([idAt(FIRST_MINUTES), idAt(SECOND_MINUTES)]);
        const { plan } = await clean(bridge, {});
        const later = idAt(LATEST_MINUTES);
        held.add(later);
        const done = await (await clean(bridge, { newest: plan?.newestId })).apply();
        expect([...held]).toEqual([later]);
        expect(done?.result).toMatchObject({ totalDeleted: 2, scanned: 2 });
    });

    it("is refused without the id of the preview", async () => {
        const { held, bridge } = planted([idAt(LATEST_MINUTES)]);
        await expect((await clean(bridge, {})).apply()).rejects.toThrow("pass --newest");
        expect(held.size).toBe(1);
    });

    it("changes nothing in an empty channel", async () => {
        const done = await (await clean(planted([]).bridge, {})).apply();
        expect(done?.result).toMatchObject({ totalDeleted: 0 });
    });
});
