#!/usr/bin/env bun
import { dispatch } from "../orchestrators/verb.orchestrator.ts";

const argv = ["inspector:serve", ...process.argv.slice(2)];
await dispatch(argv);
