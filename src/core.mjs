// Pure status logic: no Cloudflare APIs, so it runs in Node tests and in the Worker.
export const KEEP_RECENT = 288;   // 24 h at 5-minute checks
export const KEEP_DAYS = 90;
export const KEEP_INCIDENTS = 30;
export const STATE = { DOWN: 0, UP: 1, SLOW: 2 };

export function emptySite() { return { status: null, since: 0, last: null, recent: [], daily: {}, incidents: [] }; }

// Decide the state of one probe result for a site config.
export function judge(site, status, ms) {
  const ok = site.expect === "<500" ? status > 0 && status < 500 : status > 0 && status < 400;
  if (!ok) return STATE.DOWN;
  return ms > (site.slow || 4000) ? STATE.SLOW : STATE.UP;
}

const dayKey = (t) => new Date(t).toISOString().slice(0, 10);

// Fold one result into a site's history. r = { state, code, ms, err }. Returns { changed, from, to }.
export function applyResult(s, r, now) {
  const from = s.status;
  const to = r.state === STATE.DOWN ? "down" : r.state === STATE.SLOW ? "slow" : "up";
  s.last = { t: now, code: r.code, ms: r.ms, err: r.err || "" };
  s.recent.push([now, r.state, r.ms]);
  if (s.recent.length > KEEP_RECENT) s.recent.splice(0, s.recent.length - KEEP_RECENT);
  const k = dayKey(now);
  const d = s.daily[k] || (s.daily[k] = [0, 0, 0, 0, 0]); // checks, up, slow, down, msTotal
  d[0]++; d[r.state === STATE.UP ? 1 : r.state === STATE.SLOW ? 2 : 3]++; d[4] += r.ms || 0;
  const cutoff = dayKey(now - KEEP_DAYS * 864e5);
  for (const key of Object.keys(s.daily)) if (key < cutoff) delete s.daily[key];
  if (to !== from) {
    s.since = now;
    if (to === "down") s.incidents.push({ s: now, e: null, why: r.err || `HTTP ${r.code}` });
    else if (from === "down") { const open = [...s.incidents].reverse().find((i) => i.e === null); if (open) open.e = now; }
  }
  if (s.incidents.length > KEEP_INCIDENTS) s.incidents.splice(0, s.incidents.length - KEEP_INCIDENTS);
  s.status = to;
  return { changed: from !== null && to !== from, from, to };
}

// Uptime % over the last `days` days from daily buckets (slow counts as up). null when no data.
export function uptime(s, days, now) {
  const from = dayKey(now - (days - 1) * 864e5);
  let checks = 0, down = 0;
  for (const [k, d] of Object.entries(s.daily)) if (k >= from) { checks += d[0]; down += d[3]; }
  return checks ? Math.round((1 - down / checks) * 10000) / 100 : null;
}

export function uptime24h(s, now) {
  const from = now - 864e5; let n = 0, down = 0;
  for (const [t, st] of s.recent) if (t >= from) { n++; if (st === STATE.DOWN) down++; }
  return n ? Math.round((1 - down / n) * 10000) / 100 : null;
}

// Public JSON for the page: config merged with state.
export function publicStatus(config, state, now) {
  const sites = config.sites.map((c) => {
    const s = state.sites[c.id] || emptySite();
    const ms = s.recent.filter((x) => x[1] !== STATE.DOWN).map((x) => x[2]);
    return {
      id: c.id, name: c.name, group: c.group, url: c.url, status: s.status || "unknown", since: s.since, last: s.last,
      avgMs24h: ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : null,
      up: { d1: uptime24h(s, now), d7: uptime(s, 7, now), d30: uptime(s, 30, now), d90: uptime(s, 90, now) },
      daily: s.daily, incidents: s.incidents,
    };
  });
  const count = (st) => sites.filter((x) => x.status === st).length;
  return { title: config.title, updated: state.updated || 0, now, interval: config.intervalMinutes, summary: { total: sites.length, up: count("up"), slow: count("slow"), down: count("down"), unknown: count("unknown") }, sites };
}
