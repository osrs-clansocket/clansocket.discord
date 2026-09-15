const LIFECYCLE_METHOD_NAMES = new Set(["mount"]);

const LIFECYCLE_FN_NAMES = new Set([
    "runMinigame",
    "startStatusProbe",
    "startStagePoller",
    "startWorldLoop",
    "mountPauseOverlay",
    "mountEndScreen",
    "startPranksterAction",
    "startEyeCycler",
    "startRageText",
    "buildGeometricBackground",
]);

const EXEMPT_BASENAME_SUFFIXES = [".test.ts", ".test.js", ".spec.ts", ".spec.js"];

function normalize(path) {
    return path.split("\\").join("/");
}

function getBasename(path) {
    const norm = normalize(path);
    const idx = norm.lastIndexOf("/");
    return idx >= 0 ? norm.slice(idx + 1) : norm;
}

function isExemptFile(filename) {
    const basename = getBasename(filename);
    for (const suffix of EXEMPT_BASENAME_SUFFIXES) {
        if (basename.endsWith(suffix)) return true;
    }
    return false;
}

function extractCalleeName(callee) {
    if (!callee) return null;
    if (callee.type === "Identifier") return callee.name;
    if (callee.type === "MemberExpression" && callee.property) {
        if (callee.property.type === "Identifier") return callee.property.name;
    }
    if (callee.type === "ChainExpression" && callee.expression) {
        return extractCalleeName(callee.expression);
    }
    return null;
}

function isLifecycleCall(node) {
    const name = extractCalleeName(node.callee);
    if (!name) return false;
    if (LIFECYCLE_FN_NAMES.has(name)) return true;
    if (LIFECYCLE_METHOD_NAMES.has(name) && node.callee && node.callee.type !== "Identifier") {
        return true;
    }
    return false;
}

function isReturnDiscarded(node) {
    const parent = node.parent;
    if (!parent) return false;
    if (parent.type === "ExpressionStatement") return true;
    if (parent.type === "ChainExpression" && parent.parent && parent.parent.type === "ExpressionStatement") return true;
    return false;
}

function isWrappedInVoid(node) {
    const parent = node.parent;
    if (!parent) return false;
    if (parent.type === "UnaryExpression" && parent.operator === "void") return true;
    return false;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Lifecycle calls (mount/attach/start/init/subscribe and known runners) that return a handle MUST have the return value captured. Discarding the return throws away the dispose path, creating silent lifecycle drift. The dispose handle exists for a reason — either store + call it on unmount, or explicitly mark `void X()` to declare the discard is intentional.",
        },
        schema: [],
        messages: {
            handleDiscarded:
                "Lifecycle call `{{ name }}(...)` discards its return value. If the function returns a handle (`{ unmount }` / `{ stop }` / `{ dispose }`), the cleanup path is lost. Either: (a) `const handle = {{ name }}(...)` and call `handle.unmount/stop/dispose` in your teardown, OR (b) wrap as `void {{ name }}(...)` to declare the discard intentional.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        if (isExemptFile(filename)) return {};
        return {
            CallExpression(node) {
                if (!isLifecycleCall(node)) return;
                if (!isReturnDiscarded(node)) return;
                if (isWrappedInVoid(node)) return;
                const name = extractCalleeName(node.callee) || "<call>";
                context.report({ node, messageId: "handleDiscarded", data: { name } });
            },
        };
    },
};
