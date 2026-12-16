#!/usr/bin/env node
process.argv.splice(2,0,'SessionStart');
await import("./noteption-activate.js");
