import GENERATED from "./generated.mjs";
import { emptySite, applyResult, judge, publicStatus, STATE } from "./core.mjs";

const { CONFIG, HTML, CSS, JS, THEME, FAVICON } = GENERATED;
const UA = "w4nn4d13-status/1.0 (+https://status.w4nn4d13.in)";
const STALE_MS = 12 * 60 * 1000;
const SUBREQUEST_BUDGET = 45; // Workers free plan allows 50 subrequests per invocation
let running = false;

const SEC = {
  "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "DENY",
};
const CORS = { "access-control-allow-origin": "https://status.w4nn4d13.in", vary: "Origin" };
const send = (body, type, cache = "public, max-age=300", status = 200, extra = {}) => new Response(body, { status, headers: { "content-type": type, "cache-control": cache, ...SEC, ...extra } });

async function probe(site, budget) {
  const once = async () => {
    const t0 = Date.now();
    try {
      const res = await fetch(site.probe || site.url, { redirect: "follow", headers: { "user-agent": UA }, signal: AbortSignal.timeout(site.timeout || 10000), cf: { cacheTtl: 0 } });
      const ms = Date.now() - t0;
      if (res.body) res.body.cancel();
      const state = judge(site, res.status, ms);
      return { state, code: res.status, ms, err: state === STATE.DOWN ? `HTTP ${res.status}` : "" };
    } catch (e) {
      return { state: STATE.DOWN, code: 0, ms: Date.now() - t0, err: e && e.name === "TimeoutError" ? "timeout" : "connection failed" };
    }
  };
  budget.used++;
  let r = await once();
  if (r.state === STATE.DOWN && budget.used < SUBREQUEST_BUDGET) { // confirm before calling it down
    await new Promise((res) => setTimeout(res, 1500)); budget.used++; r = await once();
  }
  return r;
}

async function run(env) {
  if (running) return; running = true;
  try {
    const state = (await env.STATE.get("state", "json")) || { v: 1, sites: {}, updated: 0 };
    const now = Date.now(), budget = { used: 0 };
    const results = await Promise.all(CONFIG.sites.map(async (c) => [c, await probe(c, budget)]));
    const alerts = [];
    for (const [c, r] of results) {
      const s = state.sites[c.id] || (state.sites[c.id] = emptySite());
      const ev = applyResult(s, r, now);
      if (ev.changed) alerts.push(ev.to === "down" ? `DOWN: ${c.name} (${r.err}) ${c.url}` : ev.from === "down" ? `RECOVERED: ${c.name} is ${ev.to} again (${r.ms} ms)` : "");
    }
    const ids = new Set(CONFIG.sites.map((c) => c.id));
    for (const id of Object.keys(state.sites)) if (!ids.has(id)) delete state.sites[id];
    state.updated = now;
    await env.STATE.put("state", JSON.stringify(state));
    const lines = alerts.filter(Boolean);
    if (lines.length && env.ALERT_WEBHOOK) {
      try { await fetch(env.ALERT_WEBHOOK, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: lines.join("\n"), text: lines.join("\n") }) }); } catch {}
    }
  } finally { running = false; }
}

async function status(env, ctx) {
  const state = (await env.STATE.get("state", "json")) || { sites: {}, updated: 0 };
  if (Date.now() - (state.updated || 0) > STALE_MS) ctx.waitUntil(run(env)); // cron missed or first deploy
  return publicStatus(CONFIG, state, Date.now());
}

export default {
  async scheduled(_event, env, ctx) { ctx.waitUntil(run(env)); },
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
    switch (pathname) {
      case "/": return send(HTML, "text/html; charset=utf-8", "public, max-age=60");
      case "/app.js": return send(JS, "text/javascript; charset=utf-8");
      case "/theme.js": return send(THEME, "text/javascript; charset=utf-8");
      case "/app.css": return send(CSS, "text/css; charset=utf-8");
      case "/favicon.svg": return send(FAVICON, "image/svg+xml");
      case "/robots.txt": return send("User-agent: *\nAllow: /\n", "text/plain");
      case "/api/status": return send(JSON.stringify(await status(env, ctx)), "application/json; charset=utf-8", "public, max-age=20", 200, CORS);
      default: return send("Not found", "text/plain", "no-store", 404);
    }
  },
};
