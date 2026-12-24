const INDENT = 2;

export function emitOk(data: unknown, { pretty = false } = {}) {
    const payload = { ok: true, data };
    const text = pretty ? JSON.stringify(payload, null, INDENT) : JSON.stringify(payload);
    process.stdout.write(`${text}\n`);
}

export function emitFail(code: string, message: string, extra: Record<string, unknown> = {}): never {
    process.stderr.write(`${JSON.stringify({ ok: false, code, message, ...extra })}\n`);
    process.exit(1);
}
