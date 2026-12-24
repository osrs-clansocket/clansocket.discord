import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readRefs, refsLocation, writeRefs } from "../storage/reference.storage.ts";
import { join } from "node:path";
import { tmpdir } from "node:os";

let dir: string;

beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "csd-refs-test-"));
});

afterEach(() => {
    rmSync(dir, { force: true, recursive: true });
});

const SAMPLE_REFS = {
    categories: { meta: "333" },
    channels: { general: "444" },
    roles: { admin: "111", user: "222" },
    webhooks: { gh: "555" },
};

describe("refs-sidecar reads", () => {
    it("readRefs returns null when file is absent", () => {
        expect(readRefs({ dir })).toBeNull();
    });

    it("writeRefs then readRefs round-trips the map", () => {
        writeRefs(SAMPLE_REFS, { dir });
        expect(readRefs({ dir })).toEqual(SAMPLE_REFS);
    });

    it("readRefs fills in empty maps when keys are missing", () => {
        writeFileSync(refsLocation({ dir }), JSON.stringify({ roles: { x: "1" } }), "utf8");
        expect(readRefs({ dir })).toEqual({ categories: {}, channels: {}, roles: { x: "1" }, webhooks: {} });
    });
});

describe("refs-sidecar location", () => {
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
