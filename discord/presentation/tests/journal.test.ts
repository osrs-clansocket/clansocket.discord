import { describe, expect, it } from "vitest";
import { renderInspectorHtml } from "../writers/journal.writer.ts";

const DATA_BLOCK = /<script type="application\/json" id="csd-data">(?<data>[\s\S]*?)<\/script/iu;
const MESSAGES = [
    "</ScRiPt><script>planted()</script>",
    "</script>",
    "</SCRIPT >",
    "<!--<script>",
    '\\u003c & "quoted"',
];

const snapshotOf = function snapshotOf(contentPreview: string) {
    const entry = { ts: "2026-01-31T12:00:00.000Z", verb: "message:delete", plan: { contentPreview }, inverse: null };
    const guild = { guildId: "G1", guildName: "guild", refs: null, journal: [entry], journalTotal: 1, journalShown: 1 };
    return { snapshottedAt: "2026-01-31T12:00:00.000Z", activeGuildId: "G1", guilds: [guild] };
};

describe("a saved journal page", () => {
    it.each(MESSAGES)("keeps the deleted message %s inside its data block", (message) => {
        const snapshot = snapshotOf(message);
        const held = DATA_BLOCK.exec(renderInspectorHtml(snapshot))?.groups?.["data"] ?? "";
        expect(held).not.toContain("<");
        expect(JSON.parse(held)).toEqual(snapshot);
    });
});
