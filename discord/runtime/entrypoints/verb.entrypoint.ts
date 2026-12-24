#!/usr/bin/env bun
import { dispatch } from "../orchestrators/verb.orchestrator.ts";

await dispatch(process.argv.slice(2));
