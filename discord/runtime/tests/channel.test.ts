import { describe, expect, it } from "vitest";
import { channelDelete } from "../commands/channel.command.ts";

type Deleted = Parameters<NonNullable<typeof channelDelete.apply>>[0];

const TEXT_TYPE = 0;
const FORUM_TYPE = 15;

const sized = async (size: number) => Promise.resolve({ size });
const threads = async (size: number) => Promise.resolve({ threads: { size } });
const unreadable = async () => Promise.reject(new Error("Missing Access"));

const textWith = (fetch: () => Promise<unknown>) => ({
    isTextBased: () => true,
    isThreadOnly: () => false,
    messages: { fetch },
    type: TEXT_TYPE,
});

const forumWith = (active: number, archived: number) => ({
    isTextBased: () => false,
    isThreadOnly: () => true,
    threads: { fetchActive: async () => threads(active), fetchArchived: async () => threads(archived) },
    type: FORUM_TYPE,
});

const deletionOf = async function deletionOf(kind: object) {
    const channel = {
        delete: async () => Promise.resolve(),
        id: "C1",
        isThread: () => false,
        name: "news",
        parentId: null,
        permissionOverwrites: { cache: new Map() },
        ...kind,
    };
    const guild = { channels: { fetch: async () => Promise.resolve(channel) } };
    const call = { bridge: { getGuild: async () => Promise.resolve(guild) }, flags: { id: "C1" } };
    const plan = await channelDelete.plan?.(call as unknown as Deleted);
    const done = await channelDelete.apply?.({ ...call, plan } as unknown as Deleted);
    return { preview: plan?.description, inverse: done?.inverse, summary: done?.summary };
};

describe("the deletion of a channel", () => {
    it("offers its return when it holds no message", async () => {
        const { preview, inverse } = await deletionOf(textWith(async () => sized(0)));
        expect(preview).toBe("delete #news");
        expect(inverse).toMatchObject({ verb: "channel:create", args: { name: "news" } });
    });

    it("states the loss when it holds messages", async () => {
        const { preview, inverse } = await deletionOf(textWith(async () => sized(1)));
        expect(preview).toContain("has message history");
        expect(inverse).toBeNull();
    });

    it("states a history that cannot be read and offers no return", async () => {
        const { preview, inverse, summary } = await deletionOf(textWith(unreadable));
        expect(preview).toContain("could not be read");
        expect(summary).toContain("could not be read");
        expect(inverse).toBeNull();
    });

    it("counts the open and the archived posts of a forum", async () => {
        expect((await deletionOf(forumWith(1, 0))).inverse).toBeNull();
        expect((await deletionOf(forumWith(0, 1))).inverse).toBeNull();
        expect((await deletionOf(forumWith(0, 0))).inverse).toMatchObject({ verb: "channel:create" });
    });
});
