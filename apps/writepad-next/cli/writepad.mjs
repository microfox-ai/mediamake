#!/usr/bin/env node
// Launcher for the Writepad CLI. All the logic is in ./main.mjs (see there for what it does).
import { main } from './main.mjs';

main(process.argv.slice(2)).then((code) => { process.exitCode = code; });
