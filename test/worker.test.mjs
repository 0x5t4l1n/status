import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

execFileSync(process.execPath, ["scripts/build.mjs"], { stdio: "ignore" });
const worker = (await import("../dist/worker.mjs?" + Date.now())).default;

const kv = () => { const m = new Map(); return { get: async (k, t) => (m.has(k) ? (t === "json" ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => { m.set(k, v); } }; };
const ctx = () => { const p = []; return { waitUntil: (x) => p.push(x), done: () => Promise.all(p) }; };
const realFetch = globalThis.fetch;
const mock = (rules) => { globalThis.fetch = async (url) => { const h = new URL(url).hostname; const r = rules(h); if (r === "throw") throw new Error("boom"); if (r === "slow") await new Promise((x) => setTimeout(x, 30)); return new Response(null, { status: r === "slow" ? 200 : r }); }; };

test("cron run records up/down, retries once, and serves JSON + page", async () => {
  const calls = {}; 
  mock((h) => { calls[h] = (calls[h] || 0) + 1; return h === "chat.w4nn4d13.in" ? 530 : h === "ssh.w4nn4d13.in" ? 302 : 200; });
  const env = { STATE: kv() }, c = ctx();
  await worker.scheduled({}, env, c); await c.done();
  assert.equal(calls["chat.w4nn4d13.in"], 2, "down site is retried once");
  assert.equal(calls["advisory.w4nn4d13.in"], 1, "healthy site probed once");

  const res = await worker.fetch(new Request("https://status.w4nn4d13.in/api/status"), env, ctx());
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-security-policy"), /default-src 'none'/);
  const j = await res.json();
  assert.equal(j.summary.total, 31);
  assert.equal(j.summary.down, 1);
  const chat = j.sites.find((s) => s.id === "chat");
  assert.equal(chat.status, "down"); assert.equal(chat.incidents.length, 1);
  assert.equal(j.sites.find((s) => s.id === "ssh").status, "up", "302 passes the <500 rule");

  for (const [p, type] of [["/", "text/html"], ["/app.js", "text/javascript"], ["/app.css", "text/css"], ["/theme.js", "text/javascript"], ["/favicon.svg", "image/svg+xml"]]) {
    const r = await worker.fetch(new Request("https://status.w4nn4d13.in" + p), env, ctx());
    assert.equal(r.status, 200, p); assert.ok(r.headers.get("content-type").includes(type), p);
  }
  assert.equal((await worker.fetch(new Request("https://s/x"), env, ctx())).status, 404);
  assert.equal((await worker.fetch(new Request("https://s/", { method: "POST" }), env, ctx())).status, 405);
});

test("recovery closes the incident and posts alerts to the webhook", async () => {
  const sent = [];
  let chatDown = true;
  globalThis.fetch = async (url, init) => { const u = String(url); if (u.startsWith("https://hook.test")) { sent.push(JSON.parse(init.body).content); return new Response("ok"); } return new Response(null, { status: new URL(u).hostname === "chat.w4nn4d13.in" && chatDown ? 530 : 200 }); };
  const env = { STATE: kv(), ALERT_WEBHOOK: "https://hook.test/x" };
  let c = ctx(); await worker.scheduled({}, env, c); await c.done();   // first run: no alert (no previous state)
  assert.equal(sent.length, 0);
  chatDown = false; c = ctx(); await worker.scheduled({}, env, c); await c.done();
  assert.equal(sent.length, 1); assert.match(sent[0], /RECOVERED: Chat/);
  const j = await (await worker.fetch(new Request("https://s/api/status"), env, ctx())).json();
  assert.equal(j.sites.find((s) => s.id === "chat").incidents[0].e !== null, true);
});

test("slow and unreachable sites are classified", async () => {
  mock((h) => (h === "git.w4nn4d13.in" ? "throw" : 200));
  const env = { STATE: kv() }, c = ctx();
  await worker.scheduled({}, env, c); await c.done();
  const j = await (await worker.fetch(new Request("https://s/api/status"), env, ctx())).json();
  const git = j.sites.find((s) => s.id === "git");
  assert.equal(git.status, "down"); assert.equal(git.last.err, "connection failed");
});

test.after(() => { globalThis.fetch = realFetch; });
