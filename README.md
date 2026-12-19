# status

Up/down status page for the `w4nn4d13.in` sites, live at **https://status.w4nn4d13.in**.

The page is static and hosted on **GitHub Pages**. The probing and the data live on a **Cloudflare Worker** (`https://status-api.w4nn4d13.in/api/status`), because Pages cannot run a 5-minute cron. The Worker serves the same page too, so the API host works as a fallback if Pages is down.

- Probes every site every 5 minutes from Cloudflare's edge; a failed check is retried once before a site is marked down.
- State (24 h of checks, 90 days of daily totals, incidents) lives in one Workers KV key.
- Monochrome light/dark page with status filters, a 90-day bar per site, uptime percentages and recent incidents.
- JSON API at `/api/status`.
- Optional alerts: set the `ALERT_WEBHOOK` secret to get a POST on down and recovery.

## Layout

| Path | Purpose |
| --- | --- |
| `sites.json` | The monitored sites. Edit this to add or remove one. |
| `src/core.mjs` | Pure status logic (no Cloudflare APIs), unit tested |
| `src/worker.mjs` | Cron probe, routes, security headers |
| `src/index.html`, `app.js`, `app.css`, `theme.js` | The page |
| `scripts/build.mjs` | Bundles everything into `dist/worker.mjs` |
| `scripts/dev.mjs` | Local preview with real probes |

A site entry takes `id`, `name`, `group`, `url`, and optionally `expect: "<500"` (treat any response under 500 as up), `slow` (ms) and `probe` (a different URL to check, for hosts behind a Worker route in the same zone, which a Worker subrequest cannot reach).

## Develop

```sh
npm test               # unit and end-to-end tests with a mocked network
npm run dev -- 8788    # preview at http://127.0.0.1:8788
```

## Deploy

The page deploys itself: every push to `main` runs `.github/workflows/pages.yml` (tests, build, publish `_site/` to Pages, custom domain `status.w4nn4d13.in`).

The Worker is deployed separately:

```sh
npx wrangler login
npm run deploy
```

`wrangler.toml` holds the KV binding, the 5-minute cron and the `status.w4nn4d13.in` custom domain. Create the KV namespace first and put its id in `wrangler.toml` if you deploy to another account.

## License

MIT
