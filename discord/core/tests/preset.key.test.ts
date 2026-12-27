import { describe, expect, it } from "vitest";
import declared from "../declarations/guild.declaration.json" with { type: "json" };
import { validateConfig } from "../validators/guild.validator.ts";
import type { GuildConfig } from "../types/preset.types.ts";

function parsed(value: unknown): GuildConfig {
    const config: GuildConfig = JSON.parse(JSON.stringify(value));
    return config;
}

const CHANNEL = { name: "general", ref: "general" };

describe("validateConfig keys", () => {
    it("passes the settings file of this server", () => {
        expect(validateConfig(parsed(declared)).errors).toEqual([]);
    });

    it("refuses a misspelled list at the top", () => {
        const { valid, errors } = validateConfig(parsed({ rootChanels: [CHANNEL] }));
        expect(valid).toBe(false);
        expect(errors[0]).toContain("rootChanels is not a known key");
    });

    it("refuses a misspelled deny of a permission", () => {
        const permission = { channel: "general", denny: "ViewChannel", role: "@everyone" };
        const { errors } = validateConfig(parsed({ permissions: [permission], rootChannels: [CHANNEL] }));
        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain("permissions[0].denny is not a known key");
    });
});

describe("validateConfig keys inside a list", () => {
    it("names the place of an unknown key inside a category", () => {
        const category = { channels: [{ ...CHANNEL, topc: "x" }], name: "Updates", ref: "updates" };
        const { errors } = validateConfig(parsed({ categories: [category] }));
        expect(errors).toHaveLength(1);
        expect(errors[0]).toContain("categories[0].channels[0].topc is not a known key");
    });

    it("refuses an unknown key of the brand and of a forum tag", () => {
        const forum = { ...CHANNEL, tags: [{ moderatd: true, name: "idea" }] };
        const brand = { author: { name: "x" }, footer: { icon: "y", text: "x" } };
        const { errors } = validateConfig(parsed({ brand, rootChannels: [forum] }));
        expect(errors).toHaveLength(2);
        expect(errors[0]).toContain("brand.footer.icon is not a known key");
        expect(errors[1]).toContain("rootChannels[0].tags[0].moderatd is not a known key");
    });

    it("passes a note that opens with an underscore", () => {
        expect(validateConfig(parsed({ _doc: "a note", rootChannels: [{ ...CHANNEL, _why: "x" }] })).valid).toBe(true);
    });
});
