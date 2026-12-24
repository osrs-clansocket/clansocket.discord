export type EmbedTone = "default" | "info" | "success" | "warning" | "error";

export interface BrandColors {
    default?: number;
    info?: number;
    success?: number;
    warning?: number;
    error?: number;
}

export interface BrandFooter {
    text: string;
    iconUrl?: string;
}

export interface BrandAuthor {
    name: string;
    iconUrl?: string;
    url?: string;
}

export interface BrandConfig {
    name?: string;
    colors?: BrandColors;
    footer?: BrandFooter;
    author?: BrandAuthor;
    thumbnailUrl?: string;
}
