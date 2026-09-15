export function summarizeOps(counts: Record<string, number>): { total: number; summary: string } {
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const summary =
        Object.entries(counts)
            .filter(([_, n]) => n > 0)
            .map(([k, n]) => `${k}=${n}`)
            .join(", ") || "none";
    return { total, summary };
}
