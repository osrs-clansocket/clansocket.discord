import { describe, expect, it } from "vitest";
import { renderApplySummary } from "../../src/applier/summary-renderer.ts";

const COLOR_OK = 5763719;
const COLOR_PARTIAL = 16705372;
const COLOR_FAIL = 15548997;

function emptyDiff() {
    return {
        roles: { create: [], update: [], position: [] },
        categories: { create: [], update: [] },
        channels: { create: [], update: [] },
        permissions: { set: [] },
        guild: null,
        onboarding: null,
        messages: { send: [] },
        webhooks: { create: [] },
        delete: { channels: [], categories: [], roles: [] },
    };
}

describe("renderApplySummary embed shape", () => {
    it("returns embeds array with a single embed", () => {
        const out = renderApplySummary({ diff: emptyDiff(), refMap: { roles: {} }, ops: [], errors: [] });
        expect(out.embeds).toHaveLength(1);
        expect(out.embeds[0].title).toBe("csd apply");
    });

    it("uses success color when no errors", () => {
        const out = renderApplySummary({
            diff: emptyDiff(),
            refMap: { roles: {} },
            ops: [{ label: "x", verb: "v", summary: "s" }],
            errors: [],
        });
        expect(out.embeds[0].color).toBe(COLOR_OK);
    });

    it("uses partial color when some ops succeed and some errors", () => {
        const out = renderApplySummary({
            diff: emptyDiff(),
            refMap: { roles: {} },
            ops: [{ label: "x", verb: "v", summary: "s" }],
            errors: [{ label: "y", message: "boom" }],
        });
        expect(out.embeds[0].color).toBe(COLOR_PARTIAL);
    });

    it("uses fail color when zero ops and only errors", () => {
        const out = renderApplySummary({
            diff: emptyDiff(),
            refMap: { roles: {} },
            ops: [],
            errors: [{ label: "y", message: "boom" }],
        });
        expect(out.embeds[0].color).toBe(COLOR_FAIL);
    });

    it("emits an ops count + error count in description", () => {
        const out = renderApplySummary({
            diff: emptyDiff(),
            refMap: { roles: {} },
            ops: [{ label: "x" }, { label: "y" }],
            errors: [{ label: "z", message: "no" }],
        });
        expect(out.embeds[0].description).toBe("**2** ops · **1** errors");
    });

    it("emits a field per populated section", () => {
        const diff = emptyDiff();
        diff.roles.create = [{ ref: "test-role", name: "Test" }];
        diff.channels.create = [{ ref: "test-ch", name: "test", type: "text" }];
        const out = renderApplySummary({
            diff,
            refMap: { roles: { "test-role": "123" }, channels: { "test-ch": "456" } },
            ops: [],
            errors: [],
        });
        const fieldNames = out.embeds[0].fields.map((f: any) => f.name);
        expect(fieldNames).toContain("Roles created (1)");
        expect(fieldNames).toContain("Channels created (1)");
    });

    it("caps each field value at 1024 chars", () => {
        const diff = emptyDiff();
        diff.roles.create = Array.from({ length: 200 }, (_, i) => ({ ref: `role-${i}`, name: `Role${i}` }));
        const refMap = {
            roles: Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`role-${i}`, `id-${i}`.padEnd(20, "0")])),
        };
        const out = renderApplySummary({ diff, refMap, ops: [], errors: [] });
        for (const field of out.embeds[0].fields) {
            expect(field.value.length).toBeLessThanOrEqual(1024);
        }
    });

    it("includes a timestamp", () => {
        const out = renderApplySummary({ diff: emptyDiff(), refMap: { roles: {} }, ops: [], errors: [] });
        const ts = out.embeds[0].timestamp as string;
        expect(typeof ts).toBe("string");
        expect(ts.length).toBeGreaterThanOrEqual(20);
        expect(ts.includes("T")).toBe(true);
    });
});
