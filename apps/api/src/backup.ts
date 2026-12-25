// Writes a consistent copy of the live database: bun run backup [target-file]
import { Database } from "bun:sqlite";
import { dirname, join } from "node:path";
import { databasePath } from "./db/index.ts";

const stamp = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
const target = process.argv[2] ?? join(dirname(databasePath), `backup-${stamp}.sqlite`);
new Database(databasePath, { readwrite: true, create: false }).run("VACUUM INTO ?", [target]);
console.log(target);
