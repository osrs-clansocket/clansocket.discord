import type { APIEmbed } from "discord.js";
import { describe, expect, it } from "vitest";
import { brandPayload } from "../generators/embed.generator.ts";
import type { BrandConfig, EmbedTone } from "../types/brand.types.ts";

const DEFAULT_COLOR = 100;
const INFO_COLOR = 200;
const SUCCESS_COLOR = 300;
const WARNING_COLOR = 400;
const ERROR_COLOR = 500;
const FALLBACK_COLOR = 99;
const EMBED_COLOR = 7;
const OVERRIDDEN_COLOR = 999;

const sampleBrand: BrandConfig = {
    author: { iconUrl: "https://example.com/author.png", name: "TestBrand", url: "https://example.com" },
    colors: {
        default: DEFAULT_COLOR,
        error: ERROR_COLOR,
        info: INFO_COLOR,
        success: SUCCESS_COLOR,
        warning: WARNING_COLOR,
    },
    footer: { iconUrl: "https://example.com/footer.png", text: "TestBrand • footer" },
    name: "TestBrand",
    thumbnailUrl: "https://example.com/thumb.png",
};

const applyBrandTo = function applyBrandTo(embed: APIEmbed, brand: BrandConfig | null, tone: EmbedTone) {
    const wrapped = brandPayload({ embeds: [embed] }, brand, tone);
    return wrapped.embeds[0];
};

describe("brandPayload colours", () => {
    it("returns embeds unchanged when brand is null", () => {
        const embed = { color: 1, title: "x" };
        expect(applyBrandTo(embed, null, "default")).toEqual(embed);
    });

    it("applies brand color matching the tone", () => {
        expect(applyBrandTo({ title: "x" }, sampleBrand, "success")?.color).toBe(SUCCESS_COLOR);
    });

    it("falls back to brand.colors.default when tone missing", () => {
        const brand = { colors: { default: FALLBACK_COLOR } };
        expect(applyBrandTo({ title: "x" }, brand, "success")?.color).toBe(FALLBACK_COLOR);
    });

    it("preserves embed.color if brand has no color for tone or default", () => {
        const brand = { footer: { text: "X" } };
        expect(applyBrandTo({ color: EMBED_COLOR, title: "x" }, brand, "info")?.color).toBe(EMBED_COLOR);
    });

    it("brand color always wins when tone resolves", () => {
        const result = applyBrandTo({ color: OVERRIDDEN_COLOR, title: "x" }, sampleBrand, "warning");
        expect(result?.color).toBe(WARNING_COLOR);
    });
});

describe("brandPayload footer", () => {
    it("attaches brand footer when embed has none", () => {
        const result = applyBrandTo({ title: "x" }, sampleBrand, "default");
        expect(result?.footer).toEqual({ icon_url: "https://example.com/footer.png", text: "TestBrand • footer" });
    });

    it("preserves existing embed footer", () => {
        const result = applyBrandTo({ footer: { text: "custom" }, title: "x" }, sampleBrand, "default");
        expect(result?.footer).toEqual({ text: "custom" });
    });
});

describe("brandPayload author and thumbnail", () => {
    it("attaches brand author when embed has none", () => {
        const result = applyBrandTo({ title: "x" }, sampleBrand, "default");
        expect(result?.author).toEqual({
            icon_url: "https://example.com/author.png",
            name: "TestBrand",
            url: "https://example.com",
        });
    });

    it("attaches brand thumbnail when embed has none", () => {
        const result = applyBrandTo({ title: "x" }, sampleBrand, "default");
        expect(result?.thumbnail).toEqual({ url: "https://example.com/thumb.png" });
    });

    it("omits author and thumbnail when brand lacks them", () => {
        const brand = { colors: { default: 1 }, footer: { text: "X" } };
        const result = applyBrandTo({ title: "x" }, brand, "default");
        expect(result?.author).toBeUndefined();
        expect(result?.thumbnail).toBeUndefined();
    });
});

describe("brandPayload payloads", () => {
    it("returns payload unchanged when no embeds field", () => {
        const payload = { content: "hi" };
        expect(brandPayload(payload, sampleBrand, "default")).toEqual(payload);
    });

    it("applies brand to every embed in the array", () => {
        const embeds: APIEmbed[] = [{ title: "a" }, { title: "b" }];
        const result = brandPayload({ embeds }, sampleBrand, "success");
        expect(result.embeds).toHaveLength(2);
        expect(result.embeds[0]?.color).toBe(SUCCESS_COLOR);
        expect(result.embeds[1]?.color).toBe(SUCCESS_COLOR);
    });

    it("preserves content alongside branded embeds", () => {
        const embeds: APIEmbed[] = [{ title: "x" }];
        const result = brandPayload({ content: "msg", embeds }, sampleBrand, "info");
        expect(result.content).toBe("msg");
        expect(result.embeds[0]?.color).toBe(INFO_COLOR);
    });
});
