#!/usr/bin/env node
import { config as loadDotenv } from "dotenv";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { dispatch } from "../src/cli/dispatch.ts";

const envPath = resolve(process.cwd(), ".env");
if (existsSync(envPath)) loadDotenv({ path: envPath, quiet: true });

const argv = ["inspector:serve", ...process.argv.slice(2)];
await dispatch(argv);
