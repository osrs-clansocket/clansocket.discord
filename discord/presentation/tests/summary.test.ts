import { describe, expect, it } from "vitest";
import { renderApplySummary } from "../reporters/summary.reporter.ts";
import type { AppliedOp, Diff, FailedOp } from "../../core/types/difference.types.ts";
import type { RefMap } from "../../core/types/preset.types.ts";

const COLOR_OK = 5763719;
const COLOR_PARTIAL = 16705372;
const COLOR_FAIL = 15548997;
const FIELD_CAP = 1024;
const MANY_ROLES = 200;
const ID_WIDTH = 20;
const ISO_LENGTH = 20;

const emptyDiff = function emptyDiff(): Diff {
    return {
        roles: { create: [], update: [], position: [] },
        categories: { create: [], update: [] },
        channels: { create: [], update: [] },
        permissions: { set: [] },
        guild: null,
        onboarding: null,
        messages: { send: [], skipped: [] },
        delete: { channels: [], categories: [], roles: [], webhooks: [] },
        webhooks: { create: [], update: [] },
        orphans: { channels: [], categories: [], roles: [], webhooks: [] },
    };
};

const refs = (partial: Partial<RefMap> = {}): RefMap => ({
    roles: {},
    categories: {},
    channels: {},
    webhooks: {},
    ...partial,
});

const op = (label: string): AppliedOp => ({ label, summary: "s", verb: "v" });
const failure = (label: string, message: string): FailedOp => ({ label, message, verb: "v" });

function render(ops: AppliedOp[], errors: FailedOp[]) {
    return renderApplySummary({ diff: emptyDiff(), errors, ops, refMap: refs() }).embeds[0];
}

describe("renderApplySummary embed shape", () => {
    it("returns embeds array with a single embed", () => {
        const out = renderApplySummary({ diff: emptyDiff(), errors: [], ops: [], refMap: refs() });
        expect(out.embeds).toHaveLength(1);
        expect(out.embeds[0]?.title).toBe("csdiscord apply");
    });

    it("uses success color when no errors", () => {
        expect(render([op("x")], [])?.color).toBe(COLOR_OK);
    });

    it("uses partial color when some ops succeed and some errors", () => {
        expect(render([op("x")], [failure("y", "boom")])?.color).toBe(COLOR_PARTIAL);
    });

    it("uses fail color when zero ops and only errors", () => {
        expect(render([], [failure("y", "boom")])?.color).toBe(COLOR_FAIL);
    });

    it("emits an ops count + error count in description", () => {
        expect(render([op("x"), op("y")], [failure("z", "no")])?.description).toBe("**2** ops · **1** errors");
    });

    it("includes a timestamp", () => {
        const ts = render([], [])?.timestamp ?? "";
        expect(ts.length).toBeGreaterThanOrEqual(ISO_LENGTH);
        expect(ts.includes("T")).toBe(true);
    });
});

const roleCreate = function roleCreate(name: string, ref: string) {
    return { name, ref, color: null, perms: null, hoist: false, mentionable: false, position: null };
};

describe("renderApplySummary fields", () => {
    it("emits a field per populated section", () => {
        const diff = emptyDiff();
        diff.roles.create = [roleCreate("Test", "test-role")];
        diff.channels.create = [
            {
                name: "test",
                ref: "test-ch",
                type: "text",
                parentRef: null,
                topic: null,
                slowmode: null,
                nsfw: false,
                replacesId: null,
            },
        ];
        const refMap = refs({ channels: { "test-ch": "456" }, roles: { "test-role": "123" } });
        const embed = renderApplySummary({ diff, errors: [], ops: [], refMap }).embeds[0];
        const fieldNames = embed?.fields?.map((f) => f.name);
        expect(fieldNames).toContain("Roles created (1)");
        expect(fieldNames).toContain("Channels created (1)");
    });
});

const fieldsOf = (diff: Diff) => renderApplySummary({ diff, errors: [], ops: [], refMap: refs() }).embeds[0]?.fields;

describe("renderApplySummary deletions", () => {
    it("names a deleted webhook, and holds no field where nothing was deleted", () => {
        const diff = emptyDiff();
        expect(fieldsOf(diff)).toEqual([]);
        diff.delete.webhooks = [{ id: "WH1", name: "stale" }];
        expect(fieldsOf(diff)).toMatchObject([{ name: "Deleted (1)" }]);
        expect(fieldsOf(diff)?.[0]?.value).toContain("stale");
    });
});

describe("renderApplySummary field length", () => {
    it("caps each field value at 1024 chars", () => {
        const diff = emptyDiff();
        const indexes = Array.from({ length: MANY_ROLES }, (_, i) => i);
        diff.roles.create = indexes.map((i) => roleCreate(`Role${i}`, `role-${i}`));
        const ids = indexes.map((i) => [`role-${i}`, `id-${i}`.padEnd(ID_WIDTH, "0")]);
        const refMap = refs({ roles: Object.fromEntries(ids) });
        for (const field of renderApplySummary({ diff, errors: [], ops: [], refMap }).embeds[0]?.fields ?? []) {
            expect(field.value.length).toBeLessThanOrEqual(FIELD_CAP);
        }
    });
});
