// System: appearance, usage cache, backups, omp configuration, and about.
import { api, fmt, ui, icons, actions, store, setTheme, toggleBlur, setAccent, ACCENTS, applyTheme, applyBlur, applyAccent } from "../app.js";

function cacheTable(entries) {
  if (!entries.length) return ui.empty("Cache is empty.", icons.database);
  return ui.table({
    head: ["Key", "Kind", "Size", "Expires", ""],
    rows: entries.map((c) => ({
      cells: [
        `<span class="mono trunc" style="max-width:340px;display:inline-block;vertical-align:bottom">${fmt.esc(c.key)}</span>`,
        ui.badge(c.kind === "usage" ? "violet" : "zinc", c.kind),
        fmt.bytes(c.size),
        c.expired ? ui.badge("red", "expired") : c.expiresAt ? fmt.rel(c.expiresAt) : "—",
        `<button class="btn sm ghost" data-cache-del="${fmt.esc(c.key)}" title="Delete">${icons.trash}</button>`,
      ],
    })),
  });
}

export async function render() {
  const [cfg, cache, bk] = await Promise.all([api("/api/config"), api("/api/cache"), api("/api/backups")]);
  const o = store.overview || {};

  const appearance = `<div class="card">
    <div class="card-h"><span class="t">Appearance</span><span class="grow"></span><span class="s">Theme &amp; privacy</span></div>
    <div class="set-row"><div class="txt"><b>Accent</b><p>Pick the colorway. Affects highlights, buttons, and the ambient glow.</p></div><span class="grow"></span>
      <div class="swatches">${ACCENTS.map((a) => `<button class="swatch" data-accent-opt="${a.id}" title="${a.label}" style="background:linear-gradient(135deg, ${a.c1}, ${a.c2})"></button>`).join("")}</div></div>
    <div class="set-row"><div class="txt"><b>Theme</b><p>Light, dark, or follow the system.</p></div><span class="grow"></span>
      <div class="seg">${[["light", "Light"], ["dark", "Dark"], ["system", "System"]].map(([v, l]) => `<button data-theme-opt="${v}">${l}</button>`).join("")}</div></div>
    <div class="set-row"><div class="txt"><b>Blur sensitive info</b><p>Hide emails/account ids until hovered (for screen-sharing).</p></div><span class="grow"></span>
      <div class="toggle" data-blur-toggle></div></div>
  </div>`;

  const cacheCard = `<div class="card">
    <div class="card-h"><span class="t">Cache</span><span class="grow"></span>
      <button class="btn sm" data-clear="usage">Clear usage cache</button><button class="btn sm danger" data-clear="all">Clear all</button></div>
    <div class="card-b"><div class="note">${icons.clock} <b>usage_cache:*</b> entries are the per-account quota reports omp uses to rank accounts. Clearing them forces a fresh fetch (and re-rank) on omp's next request.</div></div>
    ${cacheTable(cache.entries)}
  </div>`;

  const backupsCard = `<div class="card">
    <div class="card-h"><span class="t">Backups</span><span class="grow"></span><button class="btn sm" data-backup>Backup now</button></div>
    ${bk.backups.length ? ui.table({ head: ["File", "Size", "Created"], rows: bk.backups.map((b) => ({ cells: [`<span class="mono">${fmt.esc(b.name)}</span>`, fmt.bytes(b.size), fmt.rel(b.mtime)] })) }) : ui.empty("No backups yet.")}
    <div class="card-b" style="border-top:1px solid var(--border)"><span class="s" style="color:var(--mut);font-size:12px">${fmt.esc(bk.backupDir)}</span></div>
  </div>`;

  const p = cfg.paths || {};
  const configCard = `<div class="card">
    <div class="card-h"><span class="t">Configuration</span><span class="grow"></span><span class="s">read-only</span></div>
    <div class="card-b">${ui.kv([
      ["agent.db", fmt.esc(p.agentDb || "—"), true], ["history.db", fmt.esc(p.historyDb || "—"), true], ["models.db", fmt.esc(p.modelsDb || "—"), true],
      ["config.yml", fmt.esc(p.configYml || "—"), true], ["models.yml", fmt.esc(p.modelsYml || "—"), true],
      ["Schema", `agent v${cfg.schema?.agent ?? "?"} · auth v${cfg.schema?.auth ?? "?"}`],
      ["omp processes", o.ompPids?.length ? o.ompPids.join(", ") + " (restart / new session to apply changes)" : "none running"],
    ])}</div>
    <div class="card-b" style="border-top:1px solid var(--border)"><div class="sect-lbl">config.yml</div>${cfg.configYml ? `<pre class="code">${fmt.esc(cfg.configYml)}</pre>` : ui.empty("No config.yml.")}</div>
    <div class="card-b" style="border-top:1px solid var(--border)"><div class="sect-lbl">models.yml</div>${cfg.modelsYml ? `<pre class="code pii">${fmt.esc(cfg.modelsYml)}</pre>` : ui.empty("No models.yml.")}</div>
    <div class="card-b" style="border-top:1px solid var(--border)"><div class="sect-lbl">DB settings</div>${cfg.settings?.length ? ui.table({ head: ["Key", "Value", "Updated"], rows: cfg.settings.map((s) => ({ cells: [`<span class="mono">${fmt.esc(s.key)}</span>`, fmt.esc(s.value), fmt.dateSec(s.updatedAt)] })) }) : `<div class="note">No DB settings — omp's config lives in config.yml.</div>`}</div>
  </div>`;

  const about = `<div class="card pad">
    <div class="sect-lbl">How omp selects accounts</div>
    <div class="note" style="margin-bottom:10px">omp balances <b>per session, not per request</b>: the first request of a session ranks accounts by remaining quota and pins one, then fails over only when it hits a rate-limit. Disabling an account removes it from that pool; <b>“Use only this”</b> on the Accounts tab forces a single account.</div>
    <div class="note">Modeled on <a href="https://github.com/Soju06/codex-lb" target="_blank" rel="noreferrer">Soju06/codex-lb</a>. omp-lb reads omp's local store (<span class="mono">~/.omp/agent</span>); it does not proxy requests, so token/cost-per-request usage isn’t tracked.</div>
  </div>`;

  return `${ui.page("System", "Appearance, cache, backups, and omp configuration.")}
    <div class="grid" style="gap:14px;max-width:880px">${appearance}${cacheCard}${backupsCard}${configCard}${about}</div>`;
}

export function mount(root) {
  applyTheme(); applyBlur(); applyAccent(); // sync .active/.on state onto freshly rendered controls
  root.addEventListener("click", async (e) => {
    const ac = e.target.closest("[data-accent-opt]"); if (ac) return setAccent(ac.dataset.accentOpt);
    const t = e.target.closest("[data-theme-opt]"); if (t) return setTheme(t.dataset.themeOpt);
    const b = e.target.closest("[data-blur-toggle]"); if (b) return toggleBlur();
    const del = e.target.closest("[data-cache-del]"); if (del) return actions.cache("delete", { key: del.dataset.cacheDel });
    const clr = e.target.closest("[data-clear]"); if (clr) { if (clr.dataset.clear === "all" && !confirm("Clear ALL cache entries?")) return; return actions.cache("clear", { scope: clr.dataset.clear }); }
    if (e.target.closest("[data-backup]")) return actions.backup();
  });
}
