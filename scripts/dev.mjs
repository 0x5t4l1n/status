// Local preview: runs the built Worker with an in-memory KV and REAL probes. node scripts/dev.mjs [port]
import { createServer } from "node:http";
import worker from "../dist/worker.mjs";
const m = new Map();
const env = { STATE: { get: async (k, t) => (m.has(k) ? (t === "json" ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => m.set(k, v) } };
const pending = []; const ctx = { waitUntil: (p) => pending.push(p) };
await worker.scheduled({}, env, ctx); await Promise.all(pending);
const port = Number(process.argv[2]) || 8788;
createServer(async (req, res) => {
  const r = await worker.fetch(new Request(`http://localhost:${port}${req.url}`, { method: req.method }), env, ctx);
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, "127.0.0.1", () => console.error(`preview on http://127.0.0.1:${port}/`));
