import { describe, expect, it } from "vitest";
import type { GuildBasedChannel } from "discord.js";
import { channelEditOf, type ChannelEditFlags } from "../rules/channel.rule.ts";

const idea = { emoji: { id: null, name: "💡" }, id: "T1", moderated: false, name: "idea" };
const bug = { emoji: null, id: "T2", moderated: true, name: "bug" };

const forum = {
    availableTags: [idea, bug],
    defaultForumLayout: 1,
    defaultReactionEmoji: { id: null, name: "👍" },
    defaultSortOrder: 0,
    name: "ideas",
    parentId: "C1",
    topic: null,
    type: 15,
};

const editOf = (flags: ChannelEditFlags, change: object = {}) =>
    channelEditOf(flags, { ...forum, ...change } as unknown as GuildBasedChannel);

describe("the former values a channel edit records", () => {
    it("holds a forum's reaction, order and layout in the words the command takes back", () => {
        const { changes, prior } = editOf({
            defaultLayout: "gallery",
            defaultReaction: "null",
            defaultSort: "creation",
        });
        expect(changes).toEqual({ defaultForumLayout: 2, defaultReactionEmoji: null, defaultSortOrder: 1 });
        const back = editOf(
            { defaultLayout: String(prior["defaultLayout"]), defaultReaction: String(prior["defaultReaction"]) },
            changes,
        );
        expect(back.changes).toEqual({ defaultForumLayout: 1, defaultReactionEmoji: { id: null, name: "👍" } });
        expect(editOf({ defaultSort: String(prior["defaultSort"]) }, changes).changes).toEqual({ defaultSortOrder: 0 });
    });

    it("names an order and a reaction the forum did not have", () => {
        const unset = { defaultReactionEmoji: null, defaultSortOrder: null };
        const { prior } = editOf({ defaultReaction: '{"name":"👎"}', defaultSort: "latest" }, unset);
        expect(prior).toEqual({ defaultReaction: "null", defaultSort: "null" });
        const back = editOf({ defaultReaction: "null", defaultSort: "null" });
        expect(back.changes).toEqual({ defaultReactionEmoji: null, defaultSortOrder: null });
    });
});

describe("the tags and the unchanged values of a channel edit", () => {
    it("keeps the id of a tag that stays, and gives a removed one back without its id", () => {
        const { prior } = editOf({ tags: JSON.stringify([{ ...idea, name: "ideas" }]) });
        expect(JSON.parse(String(prior["tags"]))).toEqual([
            idea,
            { emoji: { id: null, name: null }, moderated: true, name: "bug" },
        ]);
    });

    it("refuses a value that is no JSON", () => {
        expect(() => editOf({ tags: "[idea" })).toThrow("--tags must be valid JSON");
    });

    it("records nothing for a value that stays", () => {
        expect(editOf({ defaultLayout: "list", defaultSort: "latest", name: "ideas" }).empty).toBe(true);
    });
});
