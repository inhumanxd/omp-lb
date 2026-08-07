// omp-lb app shell: API client, formatters, UI builders, icons, actions, hash router.
// View modules (./views/<id>.js) export: `render(param) -> htmlString` and optional `mount(root, param)`.

/* ---------------- API ---------------- */
export async function api(path, body) {
  const res = await fetch(path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {});
  let json; try { json = await res.json(); } catch { json = {}; }
  if (!res.ok || json.error) throw new Error(json.error || res.statusText || ("HTTP " + res.status));
  return json;
}

/* ---------------- formatters ---------------- */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const fmt = {
  esc,
  rel(ms) { if (ms == null) return "—"; const d = ms - Date.now(), a = Math.abs(d), m = Math.round(a / 6e4), h = Math.round(a / 36e5), dy = Math.round(a / 864e5); const s = a < 6e4 ? "just now" : m < 60 ? m + "m" : h < 48 ? h + "h" : dy + "d"; return s === "just now" ? s : d < 0 ? s + " ago" : "in " + s; },
  relSec(s) { return s == null ? "—" : fmt.rel(s * 1000); },
  until(ms) { if (ms == null) return "—"; let s = Math.floor((ms - Date.now()) / 1000); if (s <= 0) return "now"; const d = Math.floor(s / 86400); s -= d * 86400; const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`; },
  date(ms) { return ms == null ? "—" : new Date(ms).toLocaleString(); },
  dateSec(s) { return s == null ? "—" : new Date(s * 1000).toLocaleString(); },
  bytes(n) { if (n == null) return "—"; if (n < 1024) return n + " B"; if (n < 1048576) return (n / 1024).toFixed(0) + " KB"; return (n / 1048576).toFixed(1) + " MB"; },
  num(n) { if (n == null) return "—"; if (Math.abs(n) >= 1e9) return (n / 1e9).toFixed(2) + "B"; if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + "M"; if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(1) + "K"; return String(n); },
  pct(frac) { return frac == null ? "—" : Math.round(frac * 100) + "%"; },
  usd(n) { if (n == null) return "—"; const a = Math.abs(n); const d = a > 0 && a < 0.01 ? 4 : 2; return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: d, maximumFractionDigits: d }).format(n); },
};

/* ---------------- icons ---------------- */
const I = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
export const icons = {
  dashboard: I('<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>'),
  accounts: I('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/>'),
  sessions: I('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/>'),
  models: I('<path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/>'),
  usage: I('<path d="M3 3v18h18"/><path d="m7 14 3-4 4 3 5-7"/>'),
  system: I('<path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/><circle cx="12" cy="12" r="3.2"/>'),
  refresh: I('<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>'),
  eye: I('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>'),
  sun: I('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  moon: I('<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z"/>'),
  monitor: I('<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>'),
  copy: I('<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
  trash: I('<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>'),
  power: I('<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/>'),
  search: I('<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>'),
  clock: I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  layers: I('<path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/>'),
  inbox: I('<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.5 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.5A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.5Z"/>'),
  key: I('<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.5 12.5 8-8M16 7l3 3"/>'),
  database: I('<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>'),
  check: I('<path d="M20 6 9 17l-5-5"/>'),
};

/* ---------------- UI builders (html strings) ---------------- */
export const ui = {
  page: (title, sub, right = "") => `<div class="page-head"><div><h1>${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ""}</div><span class="grow"></span>${right}</div>`,
  statCard: ({ label, value, meta = "", icon = "", accent = "var(--primary)", pii = false }) =>
    `<div class="card stat hoverable" style="--accent:${accent}"><div class="top"><span class="lbl">${esc(label)}</span><span class="ico">${icon}</span></div><div class="val">${value}</div><div class="meta ${pii ? "pii" : ""}">${meta}</div></div>`,
  badge: (kind, text) => `<span class="badge ${kind}"><span class="dot"></span>${esc(text)}</span>`,
  bar: (frac, color) => `<div class="bar"><i style="width:${Math.max(0, Math.min(100, (frac ?? 0) * 100))}%;${color ? `background:${color}` : ""}"></i></div>`,
  card: ({ title, sub = "", actions = "", body = "" }) => `<div class="card"><div class="card-h"><span class="t">${esc(title)}</span>${sub ? `<span class="s">${esc(sub)}</span>` : ""}<span class="grow"></span>${actions}</div>${body}</div>`,
  kv: (pairs) => `<div class="kv">${pairs.filter(Boolean).map(([k, v, mono]) => `<span class="k">${esc(k)}</span><span class="v ${mono ? "mono" : ""}">${v}</span>`).join("")}</div>`,
  empty: (msg, icon = icons.inbox) => `<div class="empty">${icon}<div>${esc(msg)}</div></div>`,
  table: ({ head, rows, rowAttr }) =>
    `<table class="tbl"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr ${rowAttr ? rowAttr(r) : ""}>${r.cells.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`,
  donut(segments, centerVal, centerSub) {
    const segs = segments.filter((s) => s.value > 0);
    const total = segs.reduce((s, x) => s + x.value, 0) || 1;
    const r = 56, C = 2 * Math.PI * r; let off = 0;
    const ring = `<circle cx="74" cy="74" r="${r}" fill="none" stroke="var(--muted)" stroke-width="15"/>`;
    const arcs = segs.map((s) => { const len = (s.value / total) * C; const el = `<circle cx="74" cy="74" r="${r}" fill="none" stroke="${s.color}" stroke-width="15" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 74 74)"/>`; off += len; return el; }).join("");
    const legend = segments.map((s) => `<div class="lr"><span class="sw" style="background:${s.color}"></span><span class="nm ${s.pii ? "pii" : ""}">${esc(s.label)}</span><span class="vv">${s.value}</span></div>`).join("");
    return `<div class="donut-wrap"><svg class="donut" viewBox="0 0 148 148">${ring}${arcs}<text class="big" x="74" y="72" text-anchor="middle">${esc(centerVal)}</text><text class="sub" x="74" y="88" text-anchor="middle">${esc(centerSub)}</text></svg><div class="legend">${legend}</div></div>`;
  },
  providerColor(p, i = 0) {
    const map = { anthropic: "#d97757", "openai-codex": "#10a37f", openai: "#10a37f", "github-copilot": "#8b5cf6", google: "#4285f4", groq: "#f55036", "codex-lb": "#0ea5e9" };
    const pal = ["#4f46e5", "#16a34a", "#d97706", "#dc2626", "#0ea5e9", "#7c3aed", "#0d9488", "#db2777", "#ea580c", "#84cc16"];
    return map[p] || pal[i % pal.length];
  },
};

/* quota helpers shared by accounts/dashboard/usage */
export function quotaColor(frac, status) {
  if (status === "exhausted" || (frac != null && frac <= 0)) return "var(--red)";
  if (frac != null && frac < 0.15) return "var(--orange)";
  if (frac != null && frac < 0.4) return "var(--amber)";
  return "var(--green)";
}
export function accountStatus(a) {
  if (a.disabled) return { kind: "zinc", label: "disabled" };
  const ex = (a.quota || []).some((l) => l.status === "exhausted" || l.remainingFraction === 0);
  if (ex) return { kind: "red", label: "limited" };
  if (a.expired) return { kind: "amber", label: "token expired" };
  return { kind: "green", label: "active" };
}
export const acctName = (a) => a.email || a.accountId || a.identityKey || ("cred #" + a.id);

// Render omp's cached quota windows for an account as labelled bars.
export function quotaBars(quota, { compact = false } = {}) {
  if (!quota || !quota.length) return `<div class="note">No cached quota. omp fetches usage on next request; or clear the usage cache in System.</div>`;
  return `<div class="quota">${quota.map((l) => {
    const frac = l.remainingFraction != null ? l.remainingFraction : (l.limit ? (l.remaining ?? 0) / l.limit : null);
    const color = quotaColor(frac, l.status);
    const remTxt = l.unit === "percent" ? fmt.pct(frac) : (l.remaining != null && l.limit != null ? `${fmt.num(l.remaining)} / ${fmt.num(l.limit)}` : fmt.pct(frac));
    const reset = l.resetsAt != null ? `<span class="qreset">resets in ${fmt.until(l.resetsAt)}</span>` : "";
    const sub = !compact && l.status ? `<div class="qsub">${fmt.esc(l.status)}</div>` : "";
    return `<div class="qrow"><div class="qhead"><span class="ql">${fmt.esc(l.label || l.windowLabel || l.id)}</span><span class="grow"></span>${reset}<span class="qv" style="color:${color}">${remTxt}</span></div>${ui.bar(frac, color)}${sub}</div>`;
  }).join("")}</div>`;
}

/* ---------------- toast ---------------- */
export function toast(msg) { const t = document.getElementById("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2300); }

/* ---------------- store ---------------- */
export const store = {
  overview: null,
  async load() { this.overview = await api("/api/overview"); return this.overview; },
  get accounts() { return this.overview?.accounts?.list || []; },
};

/* ---------------- actions (mutations) ---------------- */
export const actions = {
  async account(act, id, provider) {
    const labels = { disable: `Disable account #${id}? omp stops using it (new sessions).`, delete: `Permanently remove account #${id} from agent.db? Re-login restores it.`, "keep-only": `Disable every OTHER ${provider} account so only #${id} is used?` };
    if (labels[act] && !confirm(labels[act])) return false;
    try {
      if (act === "reveal") { const r = await api("/api/account/reveal", { id }); await navigator.clipboard?.writeText(r.access || "").catch(() => {}); toast("access token copied"); return false; }
      const r = await api("/api/account/" + act, { id, provider });
      if (store.overview) store.overview.accounts.list = r.accounts;
      toast(act === "keep-only" ? "others disabled" : act + "d");
      await store.load(); rerender(); return true;
    } catch (e) { toast(act + " failed: " + e.message); return false; }
  },
  async cache(op, payload) { try { await api("/api/cache/" + op, payload); toast(op === "clear" ? "cache cleared" : "deleted"); rerender(); } catch (e) { toast(e.message); } },
  async backup() { try { const r = await api("/api/backup", {}); toast("backup: " + r.path.split("/").pop()); rerender(); } catch (e) { toast(e.message); } },
};

/* ---------------- theme + privacy ---------------- */
const THEME_KEY = "omp-lb-theme", BLUR_KEY = "omp-lb-blur", ACCENT_KEY = "omp-lb-accent";
export function applyTheme() {
  const t = localStorage.getItem(THEME_KEY) || "system";
  const dark = t === "system" ? matchMedia("(prefers-color-scheme: dark)").matches : t === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.getElementById("themeBtn").innerHTML = t === "dark" ? icons.moon : t === "light" ? icons.sun : icons.monitor;
  document.querySelectorAll("[data-theme-opt]").forEach((b) => b.classList.toggle("active", b.dataset.themeOpt === t));
}
export function setTheme(t) { localStorage.setItem(THEME_KEY, t); applyTheme(); }
function cycleTheme() { const o = ["light", "dark", "system"], c = localStorage.getItem(THEME_KEY) || "system"; setTheme(o[(o.indexOf(c) + 1) % 3]); }
export function applyBlur() { const on = localStorage.getItem(BLUR_KEY) === "1"; document.body.classList.toggle("blur-pii", on); document.getElementById("blurBtn").style.color = on ? "var(--primary)" : ""; document.querySelectorAll("[data-blur-toggle]").forEach((e) => e.classList.toggle("on", on)); }
export function toggleBlur() { localStorage.setItem(BLUR_KEY, localStorage.getItem(BLUR_KEY) === "1" ? "0" : "1"); applyBlur(); }
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);

/* ---------------- accent ---------------- */
export const ACCENTS = [
  { id: "aurora", label: "Aurora", c1: "#22d3ee", c2: "#3b82f6" },
  { id: "sunset", label: "Sunset", c1: "#fb7185", c2: "#ef4444" },
  { id: "emerald", label: "Emerald", c1: "#34d399", c2: "#0891b2" },
  { id: "magenta", label: "Magenta", c1: "#e879f9", c2: "#c026d3" },
  { id: "violet", label: "Violet", c1: "#818cf8", c2: "#7c3aed" },
  { id: "mono", label: "Mono", c1: "#a1a1aa", c2: "#52525b" },
];
export function applyAccent() {
  const a = localStorage.getItem(ACCENT_KEY) || "aurora";
  document.documentElement.dataset.accent = ACCENTS.some((x) => x.id === a) ? a : "aurora";
  document.querySelectorAll("[data-accent-opt]").forEach((b) => b.classList.toggle("active", b.dataset.accentOpt === document.documentElement.dataset.accent));
}
export function setAccent(id) { localStorage.setItem(ACCENT_KEY, id); applyAccent(); }

/* ---------------- router ---------------- */
const NAV = [
  { id: "dashboard", label: "Dashboard" },
  { id: "accounts", label: "Accounts" },
  { id: "sessions", label: "Sessions" },
  { id: "models", label: "Models" },
  { id: "usage", label: "Usage" },
  { id: "system", label: "System" },
];
const modules = {};
let current = { id: "dashboard", param: null };

export function navigate(id, param) { location.hash = "#" + id + (param ? "/" + encodeURIComponent(param) : ""); }

function parseHash() {
  const h = location.hash.replace(/^#/, "");
  const [id, ...rest] = h.split("/");
  return { id: NAV.find((n) => n.id === id) ? id : "dashboard", param: rest.length ? decodeURIComponent(rest.join("/")) : null };
}

async function route() {
  current = parseHash();
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === current.id));
  const app = document.getElementById("app");
  try {
    if (!modules[current.id]) modules[current.id] = await import(`./views/${current.id}.js`);
    const mod = modules[current.id];
    app.innerHTML = `<div class="fade-in">${await mod.render(current.param)}</div>`;
    mod.mount?.(app, current.param);
  } catch (e) { app.innerHTML = ui.empty("Failed to render: " + e.message); console.error(e); }
}

export function rerender() { return route(); }

function buildNav() {
  document.getElementById("tabs").innerHTML = NAV.map((n) => `<button data-tab="${n.id}">${icons[n.id] || ""}${n.label}</button>`).join("");
}

async function refreshStatusbar() {
  try { const o = store.overview || (await store.load()); document.getElementById("sbVer").textContent = "v" + o.version; document.getElementById("sbSync").textContent = new Date(o.generatedAt).toLocaleTimeString(); document.getElementById("sbDb").textContent = o.paths.agentDb.replace(/^.*\//, ""); const running = o.ompPids.length; document.getElementById("sbLive").className = "live" + (running ? " amber" : " idle"); document.getElementById("sbOmp").innerHTML = `${icons.power}<b>omp:</b> ${running ? "running (" + running + ")" : "idle"}`; } catch {}
}

/* ---------------- boot ---------------- */
async function reload() { await store.load(); await refreshStatusbar(); await route(); }
function boot() {
  buildNav();
  applyTheme(); applyBlur(); applyAccent();
  document.getElementById("themeBtn").onclick = cycleTheme;
  document.getElementById("blurBtn").innerHTML = icons.eye;
  document.getElementById("blurBtn").onclick = toggleBlur;
  document.getElementById("reloadBtn").innerHTML = icons.refresh;
  document.getElementById("reloadBtn").onclick = reload;
  document.getElementById("tabs").addEventListener("click", (e) => { const b = e.target.closest("button[data-tab]"); if (b) navigate(b.dataset.tab); });
  addEventListener("hashchange", route);
  store.load().then(refreshStatusbar).finally(() => { if (!location.hash) location.hash = "#dashboard"; else route(); });
  setInterval(() => store.load().then(refreshStatusbar).catch(() => {}), 30000);
}
boot();
