import { createApp } from "./app.ts";
import { openDb } from "./db/index.ts";

const app = createApp(openDb(), { webDir: process.env.WEB_DIR });
const server = Bun.serve({ port: Number(process.env.PORT ?? 3000), fetch: (req) => app.fetch(req) });
console.log(`API listening on ${server.url}`);
