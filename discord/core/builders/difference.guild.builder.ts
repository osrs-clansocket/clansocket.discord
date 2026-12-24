import { FieldEdit, isPresent, labelOf } from "../rules/difference.rule.ts";
import { FILTER_MAP, NOTIFICATIONS_MAP, VERIFICATION_MAP } from "../constants/guild.constants.ts";
import type { GuildChanges, GuildDiff, ImageChange } from "../types/difference.types.ts";
import type { GuildConfig } from "../types/preset.types.ts";
import type { GuildState } from "../types/guild.types.ts";

interface EnumField {
    key: "verification" | "filter" | "notifications";
    map: Record<string, number>;
    fallback: string;
}

const ENUM_FIELDS: readonly EnumField[] = [
    { key: "verification", map: VERIFICATION_MAP, fallback: "none" },
    { key: "filter", map: FILTER_MAP, fallback: "disabled" },
    { key: "notifications", map: NOTIFICATIONS_MAP, fallback: "all_messages" },
];

function diffEnumField(
    edit: FieldEdit<GuildChanges>,
    field: EnumField,
    desired: string | undefined,
    currentNumeric: number,
): void {
    if (!isPresent(desired) || field.map[desired] === currentNumeric) {
        return;
    }
    edit.changes[field.key] = desired;
    edit.prior[field.key] = labelOf(field.map, currentNumeric, field.fallback);
}

function imageChange(desired: string | undefined, currentUrl: string | null): ImageChange | null {
    return isPresent(desired) && desired !== "" && !currentUrl ? { path: desired } : null;
}

export function computeGuildDiff(config: GuildConfig, state: GuildState): GuildDiff | null {
    if (!config.guild) {
        return null;
    }
    const g = config.guild;
    const s = state.guild;
    const edit = new FieldEdit<GuildChanges>();
    edit.field("name", g.name, s.name);
    edit.field("description", g.description, s.description ?? "");
    for (const field of ENUM_FIELDS) {
        diffEnumField(edit, field, g[field.key], s[field.key]);
    }
    const icon = imageChange(g.icon, s.iconUrl);
    const banner = imageChange(g.banner, s.bannerUrl);
    const splash = imageChange(g.splash, s.splashUrl);
    if (edit.empty && !icon && !banner && !splash) {
        return null;
    }
    return { changes: edit.changes, prior: edit.prior, icon, banner, splash };
}
