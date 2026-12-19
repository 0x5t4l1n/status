import test from "node:test";
import assert from "node:assert/strict";
import { emptySite, applyResult, judge, uptime, uptime24h, publicStatus, STATE } from "../src/core.mjs";

const T0 = Date.parse("2026-12-19T00:00:00Z"), MIN = 60000;
const up = (ms = 200) => ({ state: STATE.UP, code: 200, ms });
const down = { state: STATE.DOWN, code: 530, ms: 300, err: "HTTP 530" };

test("judge: default, slow, down, and <500 rule", () => {
  assert.equal(judge({}, 200, 100), STATE.UP);
  assert.equal(judge({}, 301, 100), STATE.UP);
  assert.equal(judge({}, 200, 5000), STATE.SLOW);
  assert.equal(judge({}, 404, 100), STATE.DOWN);
  assert.equal(judge({}, 530, 100), STATE.DOWN);
  assert.equal(judge({}, 0, 100), STATE.DOWN);
  assert.equal(judge({ expect: "<500" }, 405, 100), STATE.UP);
  assert.equal(judge({ expect: "<500" }, 503, 100), STATE.DOWN);
});

test("first result sets status without reporting a change", () => {
  const s = emptySite();
  const r = applyResult(s, up(), T0);
  assert.deepEqual(r, { changed: false, from: null, to: "up" });
  assert.equal(s.status, "up");
});

test("down opens an incident, recovery closes it, both report changes", () => {
  const s = emptySite();
  applyResult(s, up(), T0);
  const a = applyResult(s, down, T0 + 5 * MIN);
  assert.equal(a.changed, true); assert.equal(a.to, "down");
  assert.equal(s.incidents.length, 1); assert.equal(s.incidents[0].e, null); assert.equal(s.incidents[0].why, "HTTP 530");
  applyResult(s, down, T0 + 10 * MIN);
  assert.equal(s.incidents.length, 1, "no duplicate incident while still down");
  const b = applyResult(s, up(), T0 + 15 * MIN);
  assert.equal(b.changed, true); assert.equal(b.from, "down");
  assert.equal(s.incidents[0].e, T0 + 15 * MIN);
});

test("recent ring buffer and daily buckets are capped", () => {
  const s = emptySite();
  for (let i = 0; i < 400; i++) applyResult(s, up(), T0 + i * 5 * MIN);
  assert.equal(s.recent.length, 288);
  const s2 = emptySite();
  for (let d = 0; d < 120; d++) applyResult(s2, up(), T0 + d * 864e5);
  assert.ok(Object.keys(s2.daily).length <= 91);
});

test("uptime counts slow as up and down as down", () => {
  const s = emptySite();
  applyResult(s, up(), T0); applyResult(s, { state: STATE.SLOW, code: 200, ms: 5000 }, T0 + MIN);
  applyResult(s, down, T0 + 2 * MIN); applyResult(s, up(), T0 + 3 * MIN);
  assert.equal(uptime(s, 1, T0 + 4 * MIN), 75);
  assert.equal(uptime24h(s, T0 + 4 * MIN), 75);
  assert.equal(uptime(emptySite(), 30, T0), null);
});

test("publicStatus merges config and summarises", () => {
  const cfg = { title: "t", intervalMinutes: 5, sites: [{ id: "a", name: "A", group: "g", url: "https://a/" }, { id: "b", name: "B", group: "g", url: "https://b/" }, { id: "c", name: "C", group: "g", url: "https://c/" }] };
  const st = { updated: T0, sites: { a: emptySite(), b: emptySite(), stale: emptySite() } };
  applyResult(st.sites.a, up(150), T0); applyResult(st.sites.b, down, T0);
  const p = publicStatus(cfg, st, T0 + MIN);
  assert.deepEqual(p.summary, { total: 3, up: 1, slow: 0, down: 1, unknown: 1 });
  assert.equal(p.sites.length, 3);
  assert.equal(p.sites.find((x) => x.id === "a").avgMs24h, 150);
  assert.equal(p.sites.find((x) => x.id === "c").status, "unknown");
});
