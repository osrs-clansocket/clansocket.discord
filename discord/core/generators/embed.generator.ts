import type { APIEmbed, APIEmbedAuthor, APIEmbedFooter } from "discord.js";
import type { BrandAuthor, BrandConfig, BrandFooter, EmbedTone } from "../types/brand.types.ts";

function pickColor(brand: BrandConfig, tone: EmbedTone, existing: number | undefined): number | undefined {
    const colors = brand.colors ?? {};
    return colors[tone] ?? colors.default ?? existing;
}

function footerOf(footer: BrandFooter): APIEmbedFooter {
    return footer.iconUrl ? { text: footer.text, icon_url: footer.iconUrl } : { text: footer.text };
}

function authorOf(brandAuthor: BrandAuthor): APIEmbedAuthor {
    const author: APIEmbedAuthor = { name: brandAuthor.name };
    if (brandAuthor.iconUrl) {
        author.icon_url = brandAuthor.iconUrl;
    }
    if (brandAuthor.url) {
        author.url = brandAuthor.url;
    }
    return author;
}

function brandEmbed(embed: APIEmbed, brand: BrandConfig, tone: EmbedTone): APIEmbed {
    const out: APIEmbed = { ...embed };
    const color = pickColor(brand, tone, embed.color);
    if (color !== undefined) {
        out.color = color;
    }
    if (brand.footer && !embed.footer) {
        out.footer = footerOf(brand.footer);
    }
    if (brand.author && !embed.author) {
        out.author = authorOf(brand.author);
    }
    if (brand.thumbnailUrl && !embed.thumbnail) {
        out.thumbnail = { url: brand.thumbnailUrl };
    }
    return out;
}

export interface BrandablePayload {
    content?: string | null | undefined;
    embeds?: APIEmbed[] | undefined;
}

export function brandPayload<P extends BrandablePayload>(
    payload: P,
    brand: BrandConfig | null | undefined,
    tone: EmbedTone = "default",
): P {
    if (!brand || !payload.embeds) {
        return payload;
    }
    return { ...payload, embeds: payload.embeds.map((e) => brandEmbed(e, brand, tone)) };
}
