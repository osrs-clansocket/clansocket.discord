const PATTERNS = [
    {
        dir: "/shell/dom/features/",
        suffix: "-feature.ts",
        required: "registerPageFeature",
    },
    {
        dir: "/webgl/effects/",
        suffix: "-effect.ts",
        required: "registerEffect",
    },
    {
        dir: "/pause/pause-items/",
        suffix: "-item.ts",
        required: "registerPauseMenuItem",
    },
    {
        dir: "/features/stage-icons/",
        prefix: "stage-",
        suffix: ".ts",
        required: "registerStageIcon",
    },
    {
        dir: "/snake/cheat-effects/",
        suffix: "-effect.ts",
        required: "registerCheatEffect",
    },
    {
        dir: "/snake/bosses/",
        suffix: "-boss.ts",
        required: "registerOsrsBoss",
    },
    {
        dir: "/snake/spells/",
        suffix: "-spell.ts",
        required: "registerOsrsSpell",
    },
    {
        dir: "/snake/pets/",
        suffix: "-pet.ts",
        required: "registerOsrsPet",
    },
    {
        dir: "/snake/observers/",
        suffix: "-observer.ts",
        required: "registerSnakeObserver",
    },
    {
        dir: "/snake/systems/",
        suffix: "-system.ts",
        required: "registerSnakeSystem",
    },
    {
        dir: "/snake/sigils/",
        suffix: "-sigil.ts",
        required: "registerSigil",
    },
    {
        dir: "/swarm/swarm-behaviors/",
        suffix: "-behavior.ts",
        required: "registerSwarmBehavior",
    },
    {
        dir: "/enemy/behaviors/",
        suffix: "-behavior.ts",
        required: "registerEnemyBehavior",
    },
    {
        dir: "/weapon/patterns/",
        suffix: "-pattern.ts",
        required: "registerPattern",
    },
    {
        dir: "/pause/cheat-controls/",
        suffix: "-control.ts",
        required: "registerCheatControl",
    },
    {
        dir: "/projectile/renderers/",
        suffix: "-renderer.ts",
        required: "registerProjectileRenderer",
    },
    {
        dir: "/portal/renderers/",
        suffix: "-renderer.ts",
        required: "registerPortalRenderer",
    },
    {
        dir: "/motion/easings/",
        suffix: "-easing.ts",
        required: "registerEasing",
    },
    {
        dir: "/level/curves/",
        suffix: "-curve.ts",
        required: "registerCurve",
    },
    {
        dir: "/ai/conditions/",
        suffix: "-condition.ts",
        required: "registerCondition",
    },
    {
        dir: "/ai/heuristics/",
        suffix: "-heuristic.ts",
        required: "registerHeuristic",
    },
    {
        dir: "/entity/renderers/",
        suffix: "-renderer.ts",
        required: "registerEntityRenderer",
    },
    {
        dir: "/physics/",
        suffix: "-service.ts",
        required: "registerService",
    },
    {
        dir: "/events/listeners/",
        suffix: "-listener.ts",
        required: "registerEventListener",
    },
];

const EXCLUDED_BASENAMES = new Set([
    "stage-icon-registry.ts",
    "stage-icon-barrel.ts",
    "snake-system-registry.ts",
    "snake-system-barrel.ts",
    "snake-system-types.ts",
    "swarm-behavior-barrel.ts",
    "cheat-control-barrel.ts",
    "cheat-control-registry.ts",
    "easing-barrel.ts",
    "curve-barrel.ts",
    "condition-barrel.ts",
    "heuristic-barrel.ts",
    "renderer-barrel.ts",
    "event-listener-barrel.ts",
    "pattern-barrel.ts",
    "behavior-barrel.ts",
]);

function normalize(path) {
    return path.split("\\").join("/");
}

function getBasename(path) {
    const norm = normalize(path);
    const idx = norm.lastIndexOf("/");
    return idx >= 0 ? norm.slice(idx + 1) : norm;
}

function matchPattern(path) {
    const norm = normalize(path);
    if (norm.endsWith(".test.ts")) return null;
    if (norm.endsWith("-ids.ts")) return null;
    const basename = getBasename(norm);
    if (EXCLUDED_BASENAMES.has(basename)) return null;
    for (const p of PATTERNS) {
        if (!norm.includes(p.dir)) continue;
        if (!basename.endsWith(p.suffix)) continue;
        if (p.prefix && !basename.startsWith(p.prefix)) continue;
        return p;
    }
    return null;
}

function isTopLevelCallTo(node, name) {
    if (!node || node.type !== "ExpressionStatement") return false;
    const expr = node.expression;
    if (!expr || expr.type !== "CallExpression") return false;
    const callee = expr.callee;
    if (!callee || callee.type !== "Identifier") return false;
    return callee.name === name;
}

function programHasCall(program, name) {
    for (const stmt of program.body) {
        if (isTopLevelCallTo(stmt, name)) return true;
    }
    return false;
}

export default {
    meta: {
        type: "problem",
        docs: {
            description:
                "Files in self-registration directories must call the corresponding register function at module top level.",
        },
        schema: [],
        messages: {
            missing:
                "File '{{basename}}' in '{{dir}}' must call '{{required}}(...)' at module top level to self-register.",
        },
    },
    create(context) {
        const filename = context.filename || context.getFilename();
        const matched = matchPattern(filename);
        if (!matched) return {};
        return {
            Program(node) {
                if (programHasCall(node, matched.required)) return;
                context.report({
                    node,
                    messageId: "missing",
                    data: {
                        basename: getBasename(filename),
                        dir: matched.dir,
                        required: matched.required,
                    },
                });
            },
        };
    },
};
