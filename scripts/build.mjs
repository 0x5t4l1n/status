// Builds src/generated.mjs (for tests) and dist/worker.mjs (single file to deploy).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const r = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const gen = { CONFIG: JSON.parse(r("sites.json")), HTML: r("src/index.html"), CSS: r("src/app.css"), JS: r("src/app.js"), THEME: r("src/theme.js"), FAVICON: r("src/favicon.svg") };
writeFileSync(new URL("../src/generated.mjs", import.meta.url), `export default ${JSON.stringify(gen)};\n`);
const core = r("src/core.mjs").replace(/^export /gm, "");
const worker = r("src/worker.mjs").replace(/^import .*\r?\n/gm, "");
mkdirSync(new URL("../dist", import.meta.url), { recursive: true });
writeFileSync(new URL("../dist/worker.mjs", import.meta.url), `const GENERATED = ${JSON.stringify(gen)};\n${core}\n${worker}`);
// Static copy for GitHub Pages (no response headers there, so the CSP goes in a meta tag).
const csp = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src https://status-api.w4nn4d13.in; img-src 'self' data:; base-uri 'none'; form-action 'none'";
const pageHtml = gen.HTML.replace('<meta name="color-scheme"', `<meta http-equiv="Content-Security-Policy" content="${csp}">\n<meta name="color-scheme"`);
mkdirSync(new URL("../_site", import.meta.url), { recursive: true });
for (const [f, c] of [["index.html", pageHtml], ["app.js", gen.JS], ["app.css", gen.CSS], ["theme.js", gen.THEME], ["favicon.svg", gen.FAVICON], ["robots.txt", "User-agent: *\nAllow: /\n"], [".nojekyll", ""], ["CNAME", "status.w4nn4d13.in\n"]]) writeFileSync(new URL(`../_site/${f}`, import.meta.url), c);
console.log("built dist/worker.mjs", (r("dist/worker.mjs").length / 1024).toFixed(1) + " KB");
