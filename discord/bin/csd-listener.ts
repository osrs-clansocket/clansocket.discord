#!/usr/bin/env node
import { config as loadDotenv } from "dotenv";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { startListener } from "../src/listener/listener.ts";

const envPath = resolve(process.cwd(), ".env");
if (existsSync(envPath)) loadDotenv({ path: envPath, quiet: true });

await startListener({});
