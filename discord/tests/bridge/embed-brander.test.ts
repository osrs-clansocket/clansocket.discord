import { describe, expect, it } from "vitest";
import { brandPayload } from "../../src/bridge/embed-brander.ts";

const sampleBrand = {
    author: { iconUrl: "https://example.com/author.png", name: "TestBrand", url: "https://example.com" },
    colors: { default: 100, error: 500, info: 200, success: 300, warning: 400 },
    footer: { iconUrl: "https://example.com/footer.png", text: "TestBrand • footer" },
    name: "TestBrand",
    thumbnailUrl: "https://example.com/thumb.png",
};

const applyBrandTo = function applyBrandTo(embed: any, brand: any, tone: any) {
    const wrapped = brandPayload({ embeds: [embed] }, brand, tone);
    return wrapped.embeds[0];
};

describe("brandPayload (via embed wrapping)", () => {
    it("returns embeds unchanged when brand is null", () => {
        const embed = { color: 1, title: "x" };
        const result = applyBrandTo(embed, null, "default");
        expect(result).toEqual(embed);
    });

    it("applies brand color matching the tone", () => {
        const result = applyBrandTo({ title: "x" }, sampleBrand, "success");
        expect(result.color).toBe(300);
    });

    it("falls back to brand.colors.default when tone missing", () => {
        const brand = { colors: { default: 99 } };
        const result = applyBrandTo({ title: "x" }, brand, "success");
        expect(result.color).toBe(99);
    });

    it("preserves embed.color if brand has no color for tone or default", () => {
        const brand = { footer: { text: "X" } };
        const result = applyBrandTo({ color: 7, title: "x" }, brand, "info");
        expect(result.color).toBe(7);
    });

    it("brand color always wins when tone resolves", () => {
        const result = applyBrandTo({ color: 999, title: "x" }, sampleBrand, "warning");
        expect(result.color).toBe(400);
    });

    it("attaches brand footer when embed has none", () => {
        const result = applyBrandTo({ title: "x" }, sampleBrand, "default");
        expect(result.footer).toEqual({ icon_url: "https://example.com/footer.png", text: "TestBrand • footer" });
    });

    it("preserves existing embed footer", () => {
        const result = applyBrandTo({ footer: { text: "custom" }, title: "x" }, sampleBrand, "default");
        expect(result.footer).toEqual({ text: "custom" });
    });

    it("attaches brand author when embed has none", () => {
        const result = applyBrandTo({ title: "x" }, sampleBrand, "default");
        expect(result.author).toEqual({
            icon_url: "https://example.com/author.png",
            name: "TestBrand",
            url: "https://example.com",
        });
    });

    it("attaches brand thumbnail when embed has none", () => {
        const result = applyBrandTo({ title: "x" }, sampleBrand, "default");
        expect(result.thumbnail).toEqual({ url: "https://example.com/thumb.png" });
    });

    it("omits author and thumbnail when brand lacks them", () => {
        const brand = { colors: { default: 1 }, footer: { text: "X" } };
        const result = applyBrandTo({ title: "x" }, brand, "default");
        expect(result.author).toBeUndefined();
        expect(result.thumbnail).toBeUndefined();
    });

    it("returns payload unchanged when no embeds field", () => {
        const payload = { content: "hi" };
        expect(brandPayload(payload, sampleBrand, "default")).toEqual(payload);
    });

    it("applies brand to every embed in the array", () => {
        const result = brandPayload({ embeds: [{ title: "a" }, { title: "b" }] }, sampleBrand, "success");
        expect(result.embeds).toHaveLength(2);
        expect(result.embeds[0].color).toBe(300);
        expect(result.embeds[1].color).toBe(300);
    });

    it("preserves content alongside branded embeds", () => {
        const result = brandPayload({ content: "msg", embeds: [{ title: "x" }] }, sampleBrand, "info");
        expect(result.content).toBe("msg");
        expect(result.embeds[0].color).toBe(200);
    });
});
