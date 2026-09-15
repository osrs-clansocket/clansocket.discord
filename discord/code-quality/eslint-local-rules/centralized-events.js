const EVENTS_ROOT = "/src/events/";
const LISTENERS_ROOT = "/src/events/listeners/";

const EVENT_ID_SUFFIXES = ["-event-ids.ts", "-event-ids.js"];
const LISTENER_SUFFIXES = ["-listener.ts", "-listener.js"];

const EVENT_ID_CANONICAL_BASENAMES = new Set(["event-ids.ts", "event-ids.js"]);

function normalize(path) {
    return path.split("\\").join("/");
}

function getBasename(path) {
    const norm = normalize(path);
    const idx = norm.lastIndexOf("/");
    return idx >= 0 ? norm.slice(idx + 1) : norm;
}

function endsWithAny(basename, suffixes) {
    for (const suffix of suffixes) {
        if (basename.endsWith(suffix)) return true;
    }
    return false;
}

function isEventIdsFile(basename) {
    if (EVENT_ID_CANONICAL_BASENAMES.has(basename)) return true;
    return endsWithAny(basename, EVENT_ID_SUFFIXES);
}

function isListenerFile(basename) {
    return endsWithAny(basename, LISTENER_SUFFIXES);
}

function isInEventsRoot(filename) {
    const norm = normalize(filename);
    if (norm.startsWith("src/events/")) return true;
    if (norm.includes(EVENTS_ROOT)) return true;
    return false;
}

function isInListenersRoot(filename) {
    const norm = normalize(filename);
    if (norm.startsWith("src/events/listeners/")) return true;
    if (norm.includes(LISTENERS_ROOT)) return true;
    return false;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Event IDs (event-ids.ts / *-event-ids.ts) must live in src/events/. Listeners (*-listener.ts) must live in src/events/listeners/. The events surface is centrally located so cross-cutting concerns (telemetry, replay, audit, AI integration) can introspect the full event surface without scouting the codebase.",
        },
        schema: [],
        messages: {
            misplacedEventIdsFile:
                "Event-ids file '{{basename}}' lives outside src/events/. Move it. Event IDs centralize the symbol table for cross-cutting events; scattering them defeats introspection.",
            misplacedListenerFile:
                "Listener file '{{basename}}' lives outside src/events/listeners/. Move it. Listeners self-register via the glob barrel and must live in one location for the bus to find them.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        const basename = getBasename(filename);

        if (isEventIdsFile(basename) && !isInEventsRoot(filename)) {
            return {
                Program(node) {
                    context.report({
                        node,
                        messageId: "misplacedEventIdsFile",
                        data: { basename },
                    });
                },
            };
        }

        const norm = normalize(filename);
        if (norm.includes("/bin/") || norm.startsWith("bin/")) return {};

        if (isListenerFile(basename) && !isInListenersRoot(filename)) {
            return {
                Program(node) {
                    context.report({
                        node,
                        messageId: "misplacedListenerFile",
                        data: { basename },
                    });
                },
            };
        }

        return {};
    },
};
