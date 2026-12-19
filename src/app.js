(function () {
  "use strict";
  var API = /^(status-api\.w4nn4d13\.in|127\.0\.0\.1|localhost)$/.test(location.hostname) ? "" : "https://status-api.w4nn4d13.in";
  var app = document.getElementById("app"), data = null, filter = "", sfilter = "";
  function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function add(p) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) p.appendChild(arguments[i]); return p; }
  function ago(t) { var s = Math.max(0, (Date.now() - t) / 1000); return s < 90 ? "just now" : s < 5400 ? Math.round(s / 60) + " min ago" : s < 172800 ? Math.round(s / 3600) + " h ago" : Math.round(s / 86400) + " d ago"; }
  function dur(a, b) { var m = Math.max(1, Math.round(((b || Date.now()) - a) / 60000)); return m < 90 ? m + " min" : m < 2880 ? Math.round(m / 60) + " h" : Math.round(m / 1440) + " d"; }
  function pct(v) { return v == null ? "-" : v.toFixed(v === 100 ? 0 : 2) + "%"; }
  function day(offset) { return new Date(Date.now() - offset * 864e5).toISOString().slice(0, 10); }
  function bars(site) {
    var wrap = h("div", "strip"); wrap.setAttribute("role", "img"); wrap.setAttribute("aria-label", "Last 90 days of checks");
    for (var i = 89; i >= 0; i--) {
      var k = day(i), d = site.daily[k], b = h("i", "b"), cls = "sn", tip = k + ": no data";
      if (d && d[0]) {
        var up = 1 - d[3] / d[0]; tip = k + ": " + (up * 100).toFixed(2) + "% up (" + d[0] + " checks)";
        cls = d[3] === 0 ? (d[2] > d[0] / 2 ? "s2" : "s1") : up >= 0.99 ? "s2" : "s0";
      }
      b.className = "b " + cls; b.title = tip; wrap.appendChild(b);
    }
    return wrap;
  }
  function row(s) {
    var r = h("div", "row"), top = h("div", "top"), host = s.url.replace(/^https:\/\//, "").replace(/\/$/, "");
    var link = h("a", "name", s.name); link.href = s.url; link.rel = "noopener noreferrer"; link.target = "_blank";
    var label = { up: "UP", slow: "SLOW", down: "DOWN", unknown: "PENDING" }[s.status] || "PENDING";
    add(top, link, h("span", "host", host), h("span", "sp"),
      h("span", "meta", s.status === "down" ? (s.last && s.last.err) + " | down " + dur(s.since) : (s.avgMs24h != null ? s.avgMs24h + " ms avg | " : "") + "24h " + pct(s.up.d1) + " | 30d " + pct(s.up.d30)),
      h("span", "pill " + s.status, label));
    add(r, top, bars(s)); return r;
  }
  function render() {
    if (!data) return;
    var sm = data.summary, bad = sm.down > 0, app2 = h("div");
    var ban = h("div", "banner" + (bad ? " bad" : "")), left = h("div");
    add(left, h("h1", null, bad ? sm.down + (sm.down === 1 ? " site is down" : " sites are down") : sm.unknown === sm.total ? "Collecting first checks..." : sm.slow ? "Operational, " + sm.slow + " slow" : "All systems operational"),
      h("small", null, "Updated " + ago(data.updated) + " | refreshes every minute"));
    add(ban, left, h("small", null, sm.total + " sites monitored"));
    var chips = h("div", "chips");
    [["", "All", sm.total], ["up", "Up", sm.up], ["slow", "Slow", sm.slow], ["down", "Down", sm.down], ["unknown", "Pending", sm.unknown]].forEach(function (p) {
      if (p[0] === "unknown" && !p[2]) return;
      var c = h("button", "chip" + (sfilter === p[0] ? " on" : "")); c.type = "button"; c.setAttribute("aria-pressed", sfilter === p[0] ? "true" : "false");
      add(c, h("b", null, p[2]), document.createTextNode(" " + p[1]));
      c.addEventListener("click", function () { sfilter = sfilter === p[0] ? "" : p[0]; render(); });
      chips.appendChild(c);
    });
    var tools = h("div", "tools"), inp = h("input"); inp.type = "search"; inp.placeholder = "Filter sites"; inp.value = filter; inp.setAttribute("aria-label", "Filter sites");
    inp.addEventListener("input", function () { filter = inp.value.toLowerCase(); render(); inp.focus(); inp.setSelectionRange(filter.length, filter.length); });
    tools.appendChild(inp);
    add(app2, ban, chips, tools);
    var groups = {}, order = [];
    data.sites.forEach(function (s) { if (sfilter && s.status !== sfilter) return; if (filter && (s.name + " " + s.url).toLowerCase().indexOf(filter) < 0) return; if (!groups[s.group]) { groups[s.group] = []; order.push(s.group); } groups[s.group].push(s); });
    order.forEach(function (g) { var card = h("div", "card"); groups[g].forEach(function (s) { card.appendChild(row(s)); }); add(app2, h("h2", null, g + " (" + groups[g].length + ")"), card); });
    if (!order.length) app2.appendChild(h("p", "muted", "No sites match."));
    var inc = [];
    data.sites.forEach(function (s) { s.incidents.forEach(function (i) { inc.push({ n: s.name, i: i }); }); });
    inc.sort(function (a, b) { return b.i.s - a.i.s; });
    app2.appendChild(h("h2", null, "Recent incidents"));
    var box = h("div", "inc");
    if (!inc.length) box.appendChild(add(h("div"), h("span", "muted", "No incidents recorded yet.")));
    inc.slice(0, 10).forEach(function (x) {
      var d = h("div"); add(d, h("b", null, x.n), document.createTextNode(" " + (x.i.e ? "was down for " + dur(x.i.s, x.i.e) : "is down now (" + dur(x.i.s) + ")") + " - " + x.i.why), h("div", "t", new Date(x.i.s).toUTCString()));
      box.appendChild(d);
    });
    app2.appendChild(box);
    app.replaceChildren(app2);
    document.title = (bad ? "(" + sm.down + " down) " : "") + "w4nn4d13.in status";
  }
  function load() { fetch(API + "/api/status", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) { data = j; render(); }).catch(function () { if (!data) app.replaceChildren(h("p", "muted", "Could not load status. Retrying...")); }); }
  var tb = document.getElementById("theme");
  function sync() { var l = document.documentElement.dataset.theme === "dark" ? "Switch to light theme" : "Switch to dark theme"; tb.setAttribute("aria-label", l); tb.title = l; }
  sync(); tb.onclick = function () { var t = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = t; try { localStorage.setItem("status-theme", t); } catch (e) {} sync(); };
  load(); setInterval(load, 60000); setInterval(function () { if (data && !document.hidden) render(); }, 30000);
})();
