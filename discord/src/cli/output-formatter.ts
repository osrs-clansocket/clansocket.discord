export function emitOk(data, { pretty = false } = {}) {
    const payload = { ok: true, data };
    const text = pretty ? JSON.stringify(payload, null, 2) : JSON.stringify(payload);
    process.stdout.write(text + "\n");
}

export function emitFail(code, message, extra = {}) {
    process.stderr.write(JSON.stringify({ ok: false, code, message, ...extra }) + "\n");
    process.exit(1);
}
