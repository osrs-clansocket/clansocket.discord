#!/usr/bin/env node
import { dispatch } from "../src/cli/dispatch.ts";

await dispatch(process.argv.slice(2));
