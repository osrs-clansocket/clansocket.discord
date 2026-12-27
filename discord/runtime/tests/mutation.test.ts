import { describe, expect, it } from "vitest";
import { messageEdit } from "../commands/message.command.ts";
import { mutationUndo } from "../commands/mutation.command.ts";
import { webhookEdit } from "../commands/webhook.command.ts";

type Edited = Parameters<NonNullable<typeof messageEdit.apply>>[0];
type Undone = Parameters<NonNullable<typeof mutationUndo.apply>>[0];
type Rehung = Parameters<NonNullable<typeof webhookEdit.apply>>[0];

const EDIT = "message:edit";
const EMBED = { title: "new" };

const channelWith = function channelWith(message: { components: object[]; content: string; embeds: object[] }) {
    const sent: unknown[] = [];
    const shown = (parts: object[]) => parts.map((part) => ({ toJSON: () => part }));
    const msg = {
        attachments: new Map(),
        author: { id: "U1", tag: "author" },
        components: shown(message.components),
        content: message.content,
        createdAt: new Date(0),
        edit: async (payload: unknown) => {
            await Promise.resolve();
            sent.push(payload);
        },
        editedTimestamp: null,
        embeds: shown(message.embeds),
        id: "M1",
        pinned: false,
        reactions: { cache: new Map() },
    };
    const channel = { isTextBased: () => true, messages: { fetch: async () => Promise.resolve(msg) }, name: "news" };
    const guild = { channels: { fetch: async () => Promise.resolve(channel) } };
    return { bridge: { config: { posture: "strict" }, getGuild: async () => Promise.resolve(guild) }, sent };
};

const editThenUndo = async function editThenUndo(message: Parameters<typeof channelWith>[0], change: object) {
    const { bridge, sent } = channelWith(message);
    const context = { bridge, flags: { channel: "CH1", id: "M1", ...change } } as unknown as Edited;
    const plan = await messageEdit.plan?.(context);
    const edited = await messageEdit.apply?.({ ...context, plan } as unknown as Edited);
    const undo = { inverse: JSON.parse(JSON.stringify(edited?.inverse)), undoOf: { ts: "0", verb: EDIT } };
    await mutationUndo.apply?.({ bridge, flags: { entry: "0" }, plan: undo } as unknown as Undone);
    return sent[1];
};

describe("the undo of a message edit", () => {
    it("takes an added embed and added buttons away again", async () => {
        const change = { components: '[{"type":1}]', embed: JSON.stringify(EMBED) };
        const undone = await editThenUndo({ components: [], content: "text", embeds: [] }, change);
        expect(undone).toEqual({ components: [], embeds: [] });
    });

    it("sends only the part the edit changed", async () => {
        const message = { components: [], content: "former", embeds: [EMBED] };
        expect(await editThenUndo(message, { content: "text" })).toEqual({ content: "former" });
    });
});

describe("an undo that cannot carry a former value", () => {
    it.each([
        ["an empty value", { content: null }],
        ["a list", { embed: [EMBED] }],
        ["a name the command does not take", { colour: "red" }],
    ])("refuses %s and sends nothing", async (_case, args) => {
        const { bridge, sent } = channelWith({ components: [], content: "text", embeds: [] });
        const inverse = { args: { channel: "CH1", id: "M1", ...args }, verb: EDIT };
        const plan = { inverse, undoOf: { ts: "0", verb: EDIT } };
        const undone = mutationUndo.apply?.({ bridge, flags: { entry: "0" }, plan } as unknown as Undone);
        await expect(undone).rejects.toThrow("cannot undo");
        expect(sent).toHaveLength(0);
    });
});

describe("an undo whose newest change is not the one its preview showed", () => {
    const undoWith = (entry: string | undefined, posture: string) => {
        const { bridge, sent } = channelWith({ components: [], content: "text", embeds: [] });
        const inverse = { args: { channel: "CH1", content: "former", id: "M1" }, verb: EDIT };
        const plan = { inverse, undoOf: { ts: "2", verb: EDIT } };
        const context = { bridge: { ...bridge, config: { posture } }, flags: { entry }, plan };
        return { sent, undone: mutationUndo.apply?.(context as unknown as Undone) };
    };

    it.each([["1"], [undefined]])("sends nothing for the entry %s", async (entry) => {
        const { sent, undone } = undoWith(entry, "strict");
        await expect(undone).rejects.toThrow("message:edit (ts=2)");
        expect(sent).toHaveLength(0);
    });

    it("needs no entry under the yolo posture", async () => {
        const { sent, undone } = undoWith(undefined, "yolo");
        await undone;
        expect(sent).toEqual([{ content: "former" }]);
    });
});

describe("the inverse of a webhook edit", () => {
    const applied = async (changes: object, prior: object) => {
        const webhook = { edit: async () => Promise.resolve(), id: "WH1", name: "hook" };
        const guild = { client: { fetchWebhook: async () => Promise.resolve(webhook) } };
        const plan = { changes, currentName: "hook", id: "WH1", prior };
        const bridge = { getGuild: async () => Promise.resolve(guild) };
        return webhookEdit.apply?.({ bridge, flags: {}, plan } as unknown as Rehung);
    };

    it("is absent where only the picture changed, and the summary says so", async () => {
        const done = await applied({ avatar: "package.json" }, {});
        expect(done?.inverse).toBeNull();
        expect(done?.summary).toContain("no inverse for the avatar");
    });

    it("restores a former name", async () => {
        const done = await applied({ name: "new" }, { name: "hook" });
        expect(done?.inverse).toEqual({ args: { id: "WH1", name: "hook" }, verb: "webhook:edit" });
    });
});
