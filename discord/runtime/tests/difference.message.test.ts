import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyMessages } from "../orchestrators/difference.message.orchestrator.ts";
import type { ExecutorContext } from "../../core/types/difference.types.ts";

const UNKNOWN_MESSAGE = 10_008;
const MISSING_ACCESS = 50_001;

const journal = vi.hoisted(() => ({ entries: [] as object[] }));

vi.mock("../storage/journal.storage.ts", async (original) => ({
    ...(await original<object>()),
    readJournal: () => journal.entries,
}));

const SENT = {
    plan: { channelId: "C1", idempotencyKey: "welcome" },
    result: { messageId: "M1" },
    verb: "message:send",
};

const refusal = (code: number) => Object.assign(new Error(`refused ${code}`), { code });

const read = async (outcome: unknown) =>
    outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome);

const applyWith = async function applyWith(recent: unknown, former: unknown = null) {
    const errors: { label: string; message: string }[] = [];
    const ops: object[] = [];
    const ran: string[] = [];
    const fetch = async (wanted: unknown) => read(typeof wanted === "string" ? former : recent);
    const channel = { isTextBased: () => true, messages: { fetch } };
    const guild = { channels: { fetch: async () => Promise.resolve(channel) }, client: { user: { id: "BOT" } } };
    const stub = {
        bridge: { config: { guildId: "G1" }, getGuild: async () => Promise.resolve(guild) },
        diff: { messages: { send: [{ channel: "news", content: "Welcome", idempotencyKey: "welcome" }] } },
        errors,
        ops,
        refMap: { channels: { news: "C1" } },
        run: async (label: string) => {
            await Promise.resolve();
            ran.push(label);
        },
    };
    await applyMessages(stub as unknown as ExecutorContext);
    return { errors, ops, ran };
};

describe("a configured message", () => {
    beforeEach(() => {
        journal.entries = [];
    });

    it("is sent where the channel does not hold it", async () => {
        const { errors, ran } = await applyWith([]);
        expect(ran).toEqual(["message.send:news/welcome"]);
        expect(errors).toHaveLength(0);
    });

    it("is passed over where the channel holds it", async () => {
        const { ops, ran } = await applyWith([{ author: { id: "BOT" }, content: "Welcome", embeds: [] }]);
        expect(ran).toHaveLength(0);
        expect(ops).toHaveLength(1);
    });
});

describe("a configured message whose channel gives no plain answer", () => {
    beforeEach(() => {
        journal.entries = [];
    });

    it("is not sent while the channel cannot be read", async () => {
        const { errors, ran } = await applyWith(refusal(MISSING_ACCESS));
        expect(ran).toHaveLength(0);
        expect(errors).toEqual([expect.objectContaining({ label: "message.send:news/welcome" })]);
    });

    it("is sent again only where Discord states that the former one is gone", async () => {
        journal.entries = [SENT];
        expect((await applyWith([], refusal(UNKNOWN_MESSAGE))).ran).toHaveLength(1);
        const { errors, ran } = await applyWith([], refusal(MISSING_ACCESS));
        expect(ran).toHaveLength(0);
        expect(errors).toHaveLength(1);
    });
});
