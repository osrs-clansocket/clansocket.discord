import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { pruneRefs, readRefs, refsLocation, writeRefs } from "../../src/bridge/refs-sidecar.ts";
import { join } from "node:path";
import { tmpdir } from "node:os";

let dir: string;

beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "csd-refs-test-"));
});

afterEach(() => {
    rmSync(dir, { force: true, recursive: true });
});

describe("refs-sidecar", () => {
    it("readRefs returns null when file is absent", () => {
        expect(readRefs({ dir })).toBeNull();
    });

    it("writeRefs then readRefs round-trips the map", () => {
        const refs = {
            categories: { meta: "333" },
            channels: { general: "444" },
            roles: { admin: "111", user: "222" },
            webhooks: { gh: "555" },
        };
        writeRefs(refs, { dir });
        expect(readRefs({ dir })).toEqual(refs);
    });

    it("readRefs fills in empty maps when keys are missing", () => {
        const path = refsLocation({ dir });
        writeFileSync(path, JSON.stringify({ roles: { x: "1" } }), "utf8");
        const refs = readRefs({ dir });
        expect(refs).toEqual({ categories: {}, channels: {}, roles: { x: "1" }, webhooks: {} });
    });

    it("pruneRefs drops ref→id pairs whose id no longer exists live", () => {
        const refs = {
            categories: { meta: "333" },
            channels: { general: "444" },
            roles: { admin: "111", gone: "999" },
            webhooks: { gh: "555" },
        };
        const live = {
            categories: [{ id: "333" }],
            channels: [{ id: "444" }],
            roles: [{ id: "111" }],
            webhooks: [{ id: "555" }],
        };
        const pruned = pruneRefs(refs, live);
        expect(pruned.roles).toEqual({ admin: "111" });
        expect(pruned.categories).toEqual({ meta: "333" });
        expect(pruned.channels).toEqual({ general: "444" });
        expect(pruned.webhooks).toEqual({ gh: "555" });
    });

    it("pruneRefs keeps live ids unchanged", () => {
        const refs = { categories: {}, channels: { general: "444" }, roles: { admin: "111" }, webhooks: {} };
        const live = { categories: [], channels: [{ id: "444" }], roles: [{ id: "111" }, { id: "888" }], webhooks: [] };
        const pruned = pruneRefs(refs, live);
        expect(pruned.roles).toEqual({ admin: "111" });
        expect(pruned.channels).toEqual({ general: "444" });
    });

    it("refsLocation returns the absolute path to .csd-refs.json in cwd", () => {
        const loc = refsLocation({ dir });
        expect(loc.endsWith(".csd-refs.json")).toBe(true);
        expect(loc.startsWith(dir)).toBe(true);
    });

    it("writeRefs creates the file at the resolved path", () => {
        writeRefs({ categories: {}, channels: {}, roles: {}, webhooks: {} }, { dir });
        expect(existsSync(refsLocation({ dir }))).toBe(true);
    });
});
