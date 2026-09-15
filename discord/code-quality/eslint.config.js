import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import sonarjs from "eslint-plugin-sonarjs";
import prettierPlugin from "eslint-plugin-prettier";
import prettierConfig from "eslint-config-prettier";

const RULES_DIR = join(dirname(fileURLToPath(import.meta.url)), "eslint-local-rules");
const ruleFiles = readdirSync(RULES_DIR).filter((f) => f.endsWith(".js"));
const ruleEntries = await Promise.all(
    ruleFiles.map(async (f) => {
        const mod = await import(`./eslint-local-rules/${f}`);
        return [f.slice(0, -3), mod.default];
    }),
);
const LOCAL_RULES = Object.fromEntries(
    ruleEntries.filter(([_, mod]) => mod && mod.meta && typeof mod.create === "function"),
);
const LOCAL_SEVERITIES = Object.fromEntries(Object.keys(LOCAL_RULES).map((name) => [`local/${name}`, "error"]));

export default tseslint.config(
    {
        ignores: [
            "dist/**",
            "node_modules/**",
            ".lint-reports/**",
            "**/*.config.js",
            "**/*.config.ts",
            "**/*.config.mjs",
            "eslint.config.js",
            "vitest.config.ts",
            "code-quality/eslint-local-rules/**",
        ],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    prettierConfig,
    {
        plugins: {
            sonarjs: sonarjs,
            prettier: prettierPlugin,
            local: {
                rules: LOCAL_RULES,
            },
        },
        languageOptions: {
            parserOptions: { ecmaVersion: "latest", sourceType: "module" },
            globals: {
                window: "readonly",
                document: "readonly",
                navigator: "readonly",
                console: "readonly",
                fetch: "readonly",
                performance: "readonly",
                requestAnimationFrame: "readonly",
                cancelAnimationFrame: "readonly",
                setTimeout: "readonly",
                clearTimeout: "readonly",
                setInterval: "readonly",
                clearInterval: "readonly",
                FileReader: "readonly",
                Image: "readonly",
                Blob: "readonly",
                URL: "readonly",
                Event: "readonly",
                EventTarget: "readonly",
                CustomEvent: "readonly",
                HTMLElement: "readonly",
                HTMLImageElement: "readonly",
                HTMLAnchorElement: "readonly",
                HTMLCanvasElement: "readonly",
                HTMLSourceElement: "readonly",
                HTMLIFrameElement: "readonly",
                HTMLInputElement: "readonly",
                HTMLSelectElement: "readonly",
                HTMLOptionElement: "readonly",
                HTMLTextAreaElement: "readonly",
                HTMLCanvasElement: "readonly",
                CanvasRenderingContext2D: "readonly",
                KeyboardEvent: "readonly",
                MouseEvent: "readonly",
                DOMRect: "readonly",
                Navigator: "readonly",
                Node: "readonly",
                Math: "readonly",
                Date: "readonly",
                Number: "readonly",
                String: "readonly",
                Object: "readonly",
                Array: "readonly",
                Map: "readonly",
                Set: "readonly",
                Promise: "readonly",
                Error: "readonly",
                JSON: "readonly",
                Infinity: "readonly",
            },
        },
        rules: {
            "prettier/prettier": [
                "error",
                {
                    semi: true,
                    singleQuote: false,
                    tabWidth: 4,
                    trailingComma: "all",
                    printWidth: 120,
                    bracketSpacing: true,
                    arrowParens: "always",
                    endOfLine: "lf",
                },
                { usePrettierrc: false },
            ],

            ...LOCAL_SEVERITIES,

            "@typescript-eslint/no-unused-vars": [
                "error",
                { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
            ],
            "@typescript-eslint/consistent-type-imports": [
                "error",
                { prefer: "type-imports" },
            ],
            "@typescript-eslint/no-explicit-any": "off",
            "@typescript-eslint/no-non-null-assertion": "off",

            "no-implicit-coercion": "error",
            "prefer-const": "error",
            "no-var": "error",
            "eqeqeq": ["error", "always"],
            "no-console": ["error", { allow: ["warn", "error"] }],
            "max-lines": ["error", { max: 200, skipBlankLines: true, skipComments: false }],

            "sonarjs/cognitive-complexity": ["error", 20],
            "sonarjs/no-duplicate-string": ["error", { threshold: 5 }],
            "sonarjs/no-identical-functions": "error",
            "sonarjs/no-redundant-boolean": "error",
            "sonarjs/no-unused-collection": "error",
            "sonarjs/no-useless-catch": "error",
            "sonarjs/prefer-immediate-return": "error",
            "sonarjs/prefer-single-boolean-return": "error",
            "sonarjs/no-collapsible-if": "error",
            "sonarjs/no-duplicated-branches": "error",
            "sonarjs/no-identical-conditions": "error",
            "sonarjs/no-identical-expressions": "error",
            "sonarjs/no-redundant-jump": "error",
            "sonarjs/no-small-switch": "error",
            "sonarjs/no-inverted-boolean-check": "error",
            "sonarjs/no-nested-template-literals": "error",
            "sonarjs/no-nested-conditional": "error",
            "sonarjs/no-nested-switch": "error",
            "sonarjs/no-same-line-conditional": "error",
            "sonarjs/no-element-overwrite": "error",
            "sonarjs/no-extra-arguments": "error",
            "sonarjs/no-ignored-return": "error",
            "sonarjs/no-dead-store": "error",
            "sonarjs/no-gratuitous-expressions": "error",
            "sonarjs/no-redundant-assignments": "error",
            "sonarjs/non-existent-operator": "error",
            "sonarjs/prefer-while": "error",
            "sonarjs/no-empty-test-file": "error",
            "sonarjs/no-skipped-tests": "error",
        },
    },
    {
        files: ["scripts/**/*.{js,mjs,cjs}"],
        languageOptions: {
            globals: {
                process: "readonly",
                Buffer: "readonly",
                __dirname: "readonly",
                __filename: "readonly",
                console: "readonly",
            },
        },
        rules: {
            "no-console": "off",
        },
    },
);
