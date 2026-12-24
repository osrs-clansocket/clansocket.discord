export function sampled(names: string[], limit: number): string {
    const sample = names.slice(0, limit).join(", ");
    const suffix = names.length > limit ? ` ... +${names.length - limit} more` : "";
    return `${sample}${suffix}`;
}
