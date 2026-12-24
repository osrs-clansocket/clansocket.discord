#!/usr/bin/env bun
import { startListener } from "../listeners/button.listener.ts";
import { loadEnvFile } from "../resolvers/setting.resolver.ts";

loadEnvFile();

await startListener({});
