import { labelOf } from "./diff-helpers.ts";

const VERIFICATION_MAP = { none: 0, low: 1, medium: 2, high: 3, very_high: 4 };
const FILTER_MAP = { disabled: 0, members_without_roles: 1, all_members: 2 };
const NOTIFICATIONS_MAP = { all_messages: 0, only_mentions: 1 };

function isNonNullString(v: any): boolean {
    return v !== undefined && v !== null && v !== "";
}

function isPresent(v: any): boolean {
    return v !== undefined && v !== null;
}

function diffGuildField(changes: any, prior: any, key: string, desired: any, current: any): void {
    if (isPresent(desired) && desired !== current) {
        changes[key] = desired;
        prior[key] = current;
    }
}

function diffEnumField(
    changes: any,
    prior: any,
    key: string,
    desired: any,
    currentNumeric: number,
    map: Record<string, number>,
    fallback: string,
): void {
    if (!isPresent(desired)) return;
    const desiredNumeric = map[desired];
    if (desiredNumeric === currentNumeric) return;
    changes[key] = desired;
    prior[key] = labelOf(map, currentNumeric, fallback);
}

export function computeGuildDiff(config: any, state: any): any | null {
    if (!config.guild) return null;
    const g = config.guild;
    const s = state.guild;
    const changes: Record<string, any> = {};
    const prior: Record<string, any> = {};

    diffGuildField(changes, prior, "name", g.name, s.name);
    diffGuildField(changes, prior, "description", g.description, s.description ?? "");
    diffEnumField(changes, prior, "verification", g.verification, s.verification, VERIFICATION_MAP, "none");
    diffEnumField(changes, prior, "filter", g.filter, s.filter, FILTER_MAP, "disabled");
    diffEnumField(changes, prior, "notifications", g.notifications, s.notifications, NOTIFICATIONS_MAP, "all_messages");

    const icon = isNonNullString(g.icon) && !s.iconUrl ? { path: g.icon } : null;
    const banner = isNonNullString(g.banner) && !s.bannerUrl ? { path: g.banner } : null;
    const splash = isNonNullString(g.splash) && !s.splashUrl ? { path: g.splash } : null;

    if (Object.keys(changes).length === 0 && !icon && !banner && !splash) return null;
    return { changes, prior, icon, banner, splash };
}
