import type { BrandConfig, EmbedTone } from "../types/preset-types.ts";

function pickColor(brand: BrandConfig, tone: EmbedTone, existing: number | undefined): number | undefined {
    const colors = brand.colors ?? {};
    return colors[tone] ?? colors.default ?? existing;
}

function brandEmbed(embed: any, brand: BrandConfig | null | undefined, tone: EmbedTone = "default"): any {
    if (!brand) return embed;
    const out: any = { ...embed };
    const color = pickColor(brand, tone, embed?.color);
    if (color !== undefined) out.color = color;
    if (brand.footer && !embed?.footer) {
        out.footer = brand.footer.iconUrl
            ? { text: brand.footer.text, icon_url: brand.footer.iconUrl }
            : { text: brand.footer.text };
    }
    if (brand.author && !embed?.author) {
        const author: any = { name: brand.author.name };
        if (brand.author.iconUrl) author.icon_url = brand.author.iconUrl;
        if (brand.author.url) author.url = brand.author.url;
        out.author = author;
    }
    if (brand.thumbnailUrl && !embed?.thumbnail) {
        out.thumbnail = { url: brand.thumbnailUrl };
    }
    return out;
}

export function brandPayload(payload: any, brand: BrandConfig | null | undefined, tone: EmbedTone = "default"): any {
    if (!brand || !payload?.embeds) return payload;
    return {
        ...payload,
        embeds: payload.embeds.map((e: any) => brandEmbed(e, brand, tone)),
    };
}
