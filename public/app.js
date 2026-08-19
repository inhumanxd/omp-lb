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
  chat: I('<path d="M12 3a9 9 0 0 1 9 9 8.7 8.7 0 0 1-9 8.6 9.9 9.9 0 0 1-3.7-.7L3 21l1.2-4.2A8.4 8.4 0 0 1 3 12a9 9 0 0 1 9-9Z"/>'),
  send: I('<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>'),
  stop: I('<rect x="6" y="6" width="12" height="12" rx="2"/>'),
  x: I('<path d="M18 6 6 18M6 6l12 12"/>'),
  expand: I('<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'),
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
export function providerLabel(p) {
  const s = String(p || "");
  const host = /https?:\/\/([^/]+)/.exec(s);
  if (host) return "mcp · " + host[1].replace(/^www\./, "");
  return s;
}
export function healthRank(a) {
  const st = accountStatus(a).label;
  return st === "limited" ? 0 : a.disabled ? 2 : 1;
}
export const acctName = (a) => a.email || a.accountId || a.identityKey || ("cred #" + a.id);

// Quota windows: bar = used (Claude-style). Color still tracks remaining.
export function quotaBars(quota, { compact = false } = {}) {
  if (!quota || !quota.length) return `<div class="note">No quota yet. Refresh in the header, or wait for omp to fetch usage.</div>`;
  return `<div class="quota">${quota.map((l) => {
    const rem = l.remainingFraction != null ? l.remainingFraction : (l.limit ? (l.remaining ?? 0) / l.limit : null);
    const used = l.usedFraction != null ? l.usedFraction : (rem != null ? Math.max(0, 1 - rem) : null);
    const color = quotaColor(rem, l.status);
    const usedTxt = used != null ? fmt.pct(used) + " used" : "—";
    const leftTxt = rem != null ? fmt.pct(rem) + " left" : "";
    const abs = (l.used != null && l.limit != null) ? `${fmt.num(l.used)} / ${fmt.num(l.limit)}` : "";
    const reset = l.resetsAt != null
      ? (l.resetsAt - Date.now() > 36e5 * 36
        ? "Resets " + new Date(l.resetsAt).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })
        : "Resets in " + fmt.until(l.resetsAt))
      : "";
    return `<div class="qrow">
      <div class="qhead">
        <div class="qleft"><span class="ql">${fmt.esc(l.label || l.windowLabel || l.id)}</span>${reset ? `<span class="qreset">${esc(reset)}</span>` : ""}</div>
        <span class="grow"></span>
        <span class="qnums"><span class="qv" style="color:${color}">${usedTxt}</span>${leftTxt ? `<span class="qavail">${esc(leftTxt)}</span>` : ""}${abs ? `<span class="qavail">${esc(abs)}</span>` : ""}</span>
      </div>
      ${ui.bar(used, color)}
    </div>`;
  }).join("")}</div>`;
}

/* ---------------- toast ---------------- */
export function toast(msg) { const t = document.getElementById("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2300); }

/* ---------------- store ---------------- */
export const store = {
  overview: null,
  async load(force) { this.overview = await api("/api/overview" + (force ? "?refresh=1" : "")); return this.overview; },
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
  const t = localStorage.getItem(THEME_KEY) || "dark"; // Celestial default: deep dark spaces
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
  { id: "celestial", label: "Celestial", c1: "#25b0bc", c2: "#e95378" },
  { id: "aurora", label: "Aurora", c1: "#22d3ee", c2: "#3b82f6" },
  { id: "sunset", label: "Sunset", c1: "#fb7185", c2: "#ef4444" },
  { id: "emerald", label: "Emerald", c1: "#34d399", c2: "#0891b2" },
  { id: "magenta", label: "Magenta", c1: "#e879f9", c2: "#c026d3" },
  { id: "violet", label: "Violet", c1: "#818cf8", c2: "#7c3aed" },
  { id: "mono", label: "Mono", c1: "#a1a1aa", c2: "#52525b" },
];
export function applyAccent() {
  const a = localStorage.getItem(ACCENT_KEY) || "celestial";
  document.documentElement.dataset.accent = ACCENTS.some((x) => x.id === a) ? a : "celestial";
  document.querySelectorAll("[data-accent-opt]").forEach((b) => b.classList.toggle("active", b.dataset.accentOpt === document.documentElement.dataset.accent));
}
export function setAccent(id) { localStorage.setItem(ACCENT_KEY, id); applyAccent(); }

/* ---------------- router ---------------- */
const NAV = [
  { id: "dashboard", label: "Dashboard", group: "Overview" },
  { id: "chat", label: "Chat", group: "Assistant" },
  { id: "usage", label: "Usage", group: "Overview" },
  { id: "accounts", label: "Accounts", group: "Workspace" },
  { id: "sessions", label: "Sessions", group: "Workspace" },
  { id: "models", label: "Models", group: "Workspace" },
  { id: "system", label: "System", group: "System" },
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
  document.body.classList.toggle("chat-full", current.id === "chat");
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === current.id));
  const crumb = document.getElementById("crumb");
  if (crumb) crumb.textContent = NAV.find((n) => n.id === current.id)?.label || current.id;
  // Chat view is the full-screen surface: hide the floating widget there; re-attach it when leaving.
  if (chatDock) { chatDock.classList.toggle("hidden", current.id === "chat"); if (current.id !== "chat" && chat.open) chatAttach(chatPanel); }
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
  const groups = [...new Set(NAV.map((n) => n.group))];
  document.getElementById("tabs").innerHTML = groups.map((g) =>
    `<div class="nav-lbl">${g}</div>` + NAV.filter((n) => n.group === g).map((n) => `<button data-tab="${n.id}">${icons[n.id] || ""}<span>${n.label}</span></button>`).join("")
  ).join("");
}

async function refreshStatusbar() {
  try { const o = store.overview || (await store.load()); document.getElementById("sbVer").textContent = "v" + o.version; document.getElementById("sbSync").textContent = new Date(o.generatedAt).toLocaleTimeString(); document.getElementById("sbDb").textContent = o.paths.agentDb.replace(/^.*\//, ""); const running = o.ompPids.length; document.getElementById("sbLive").className = "live" + (running ? " amber" : " idle"); document.getElementById("sbOmp").innerHTML = `<b>omp</b>${running ? "running · " + running : "idle"}`; } catch {}
}

/* ---------------- command palette (⌘K) ---------------- */
const pal = { open: false, q: "", sel: 0, results: [], searchHits: [], timer: 0 };
function palCommands() {
  return [
    ...NAV.map((n) => ({ kind: "View", label: n.label, icon: icons[n.id], run: () => navigate(n.id) })),
    { kind: "Action", label: "Ask the assistant", icon: icons.chat, run: () => { if (current.id === "chat") chat.ui?.inp?.focus(); else chatWidgetToggle(true); } },
    { kind: "Action", label: "Back up agent.db now", icon: icons.database, run: () => actions.backup() },
    { kind: "Action", label: "Toggle privacy blur", icon: icons.eye, run: () => toggleBlur() },
    { kind: "Action", label: "Theme: light", icon: icons.sun, run: () => setTheme("light") },
    { kind: "Action", label: "Theme: dark", icon: icons.moon, run: () => setTheme("dark") },
    { kind: "Action", label: "Theme: system", icon: icons.monitor, run: () => setTheme("system") },
    { kind: "Action", label: "Clear usage cache", icon: icons.trash, run: () => actions.cache("clear", { scope: "usage" }) },
    { kind: "Action", label: "Refresh data", icon: icons.refresh, run: () => reload() },
  ];
}
function palFilter() {
  const q = pal.q.trim().toLowerCase();
  const cmds = palCommands().filter((c) => !q || c.label.toLowerCase().includes(q) || c.kind.toLowerCase().includes(q));
  pal.results = [...cmds, ...pal.searchHits];
  pal.sel = Math.min(pal.sel, Math.max(0, pal.results.length - 1));
}
function palSearch() {
  const q = pal.q.trim();
  clearTimeout(pal.timer);
  if (q.length < 3) { pal.searchHits = []; pal.searching = false; palFilter(); palRender(); return; }
  pal.searching = true;
  pal.timer = setTimeout(async () => {
    const seq = (pal.seq = (pal.seq || 0) + 1);
    let hits = [];
    try {
      const r = await api("/api/search?q=" + encodeURIComponent(q));
      hits = r.results.slice(0, 6).map((h) => ({
        kind: "Prompt", label: h.prompt.slice(0, 90), meta: (h.cwd || "") + (h.createdAt ? " · " + fmt.relSec(h.createdAt) : ""),
        icon: icons.sessions, run: () => navigate("sessions", h.sessionId),
      }));
    } catch {}
    if (seq !== pal.seq || !pal.open) return; // stale response or palette closed
    pal.searchHits = hits; pal.searching = false;
    palFilter(); palRender();
  }, 180);
}
function palRender() {
  const list = document.getElementById("palList");
  if (!list) return;
  let lastKind = "";
  list.innerHTML = pal.results.map((r, i) => {
    const head = r.kind !== lastKind ? `<div class="pal-group">${esc(r.kind === "View" ? "Go to" : r.kind === "Prompt" ? "Prompt history" : "Actions")}</div>` : "";
    lastKind = r.kind;
    return head + `<button class="pal-item ${i === pal.sel ? "sel" : ""}" data-i="${i}">${r.icon || ""}<span class="pl">${esc(r.label)}</span>${r.meta ? `<span class="pm">${esc(r.meta)}</span>` : ""}${i === pal.sel ? "<kbd>↵</kbd>" : ""}</button>`;
  }).join("") + (pal.searching ? `<div class="pal-empty">Searching prompt history…</div>` : "") || `<div class="pal-empty">No matches</div>`;
  list.querySelector(".pal-item.sel")?.scrollIntoView({ block: "nearest" });
}
function palToggle(open) {
  pal.open = open ?? !pal.open;
  let el = document.getElementById("cmdk");
  if (!el) {
    el = document.createElement("div");
    el.id = "cmdk";
    el.innerHTML = `<div class="pal"><div class="pal-top">${icons.search}<input id="palInp" placeholder="Search views, actions, prompt history…" autocomplete="off"><kbd>esc</kbd></div><div class="pal-list" id="palList"></div></div>`;
    document.body.appendChild(el);
    el.addEventListener("mousedown", (e) => { if (e.target === el) palToggle(false); });
    el.addEventListener("click", (e) => { const it = e.target.closest(".pal-item"); if (it) { const r = pal.results[+it.dataset.i]; palToggle(false); r?.run(); } });
    const inp = el.querySelector("#palInp");
    inp.addEventListener("input", () => { pal.q = inp.value; pal.sel = 0; palFilter(); palRender(); palSearch(); });
    inp.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); pal.sel = Math.min(pal.sel + 1, pal.results.length - 1); palRender(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); pal.sel = Math.max(pal.sel - 1, 0); palRender(); }
      else if (e.key === "Enter") { e.preventDefault(); const r = pal.results[pal.sel]; palToggle(false); r?.run(); }
    });
  }
  el.classList.toggle("hidden", !pal.open);
  if (pal.open) {
    pal.q = ""; pal.sel = 0; pal.searchHits = [];
    const inp = el.querySelector("#palInp");
    inp.value = ""; palFilter(); palRender();
    requestAnimationFrame(() => inp.focus());
  }
}

/* ---------------- chat widget (assistant over everything omp-lb sees) ---------------- */
// Streams from POST /api/chat (SSE). The model is locked to the read-only `lb` tool
// server-side; buttons it proposes ([[nav|filter|act]]) run only on user click.
const CHAT_KEY = "omp-lb-chats";
const CHAT_LEGACY = "omp-lb-chat";
const chat = { sessions: [], active: null, model: null, open: false, max: false, catalog: null, ui: null, rail: null };
const chatId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const chatTitle = (msgs) => {
  const t = (msgs.find((m) => m.role === "user")?.content || "").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, 56) : "New chat";
};
const chatBusy = (s = chatSess()) => !!(s.abort || s.live);
function chatBlank() { return { id: chatId(), title: "New chat", updated: Date.now(), msgs: [], live: null, err: null }; }
function chatSess() {
  let s = chat.sessions.find((x) => x.id === chat.active);
  if (!s) { s = chatBlank(); chat.sessions.unshift(s); chat.active = s.id; }
  return s;
}
function chatLoad() {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(CHAT_KEY) || "null"); } catch {}
  if (!data?.sessions?.length) {
    try {
      const old = JSON.parse(sessionStorage.getItem(CHAT_LEGACY) || "{}");
      if (old.msgs?.length || old.model) {
        const s = { ...chatBlank(), title: chatTitle(old.msgs || []), msgs: old.msgs || [] };
        data = { model: old.model || null, active: s.id, sessions: [s] };
      }
    } catch {}
  }
  if (data?.sessions?.length) {
    chat.sessions = data.sessions.map((s) => ({ ...s, live: null, err: null, abort: null }));
    chat.active = data.sessions.some((s) => s.id === data.active) ? data.active : data.sessions[0].id;
    chat.model = data.model || null;
  } else {
    const s = chatBlank();
    chat.sessions = [s];
    chat.active = s.id;
  }
}
function chatPersist() {
  try {
    localStorage.setItem(CHAT_KEY, JSON.stringify({
      active: chat.active, model: chat.model,
      sessions: chat.sessions.slice(0, 40).map((x) => ({
        id: x.id, title: x.title || chatTitle(x.msgs), updated: x.updated, msgs: x.msgs.slice(-60),
      })),
    }));
  } catch {}
  chatRenderRail();
}
function chatTouch(s) {
  s.title = chatTitle(s.msgs);
  s.updated = Date.now();
  chatPersist();
}
function chatStop(s) { s?.abort?.abort(); }
function chatSetHash(id) {
  if (current.id !== "chat") return;
  const h = "#chat/" + encodeURIComponent(id);
  if (location.hash !== h) history.replaceState(null, "", h);
}
function chatNew() {
  const cur = chatSess();
  if (!cur.msgs.length && !cur.live) { chat.ui?.inp?.focus(); return; }
  const s = chatBlank();
  chat.sessions.unshift(s);
  chat.active = s.id;
  chatPersist(); chatRender();
  chatSetHash(s.id);
  chat.ui?.inp?.focus();
}
function chatSwitch(id) {
  if (!id || id === chat.active) return;
  if (!chat.sessions.some((s) => s.id === id)) return;
  chat.active = id;
  chatPersist(); chatRender();
  chatSetHash(id);
}
function chatDelete(id) {
  const i = chat.sessions.findIndex((s) => s.id === id);
  if (i < 0) return;
  chatStop(chat.sessions[i]);
  chat.sessions.splice(i, 1);
  if (!chat.sessions.length) chat.sessions.push(chatBlank());
  if (chat.active === id) chat.active = chat.sessions[0].id;
  chatPersist(); chatRender();
  chatSetHash(chat.active);
}
function chatRenderRail() {
  const el = chat.rail;
  if (!el?.isConnected) return;
  const list = [...chat.sessions].sort((a, b) => (b.updated || 0) - (a.updated || 0));
  el.innerHTML = `<div class="chat-rail-h"><b>Chats</b></div>
    <button class="btn sm ghost chat-new" data-chat="new">${icons.plus} New chat</button>
    <div class="chat-rail-list">${list.map((s) => {
      const live = !!(s.abort || s.live);
      return `<button class="chat-sess${s.id === chat.active ? " on" : ""}${live ? " live" : ""}" data-sid="${esc(s.id)}">${live ? '<i class="pulse"></i>' : ""}<span class="t">${esc(s.title || "New chat")}</span><span class="m">${fmt.rel(s.updated)}</span><span class="icon-btn sm del" data-del="${esc(s.id)}" title="Delete">${icons.x}</span></button>`;
    }).join("")}</div>`;
}
chatLoad();

const CHAT_SUGGEST = {
  dashboard: ["Give me a health summary of my omp setup", "How much did I spend this week?", "What did I work on recently?"],
  accounts: ["Which account is closest to its quota limit?", "Any disabled or expired credentials?", "When do my quota windows reset?"],
  sessions: ["What did I work on yesterday?", "Find my most expensive session", "Summarize my last session"],
  models: ["Which models do I actually use?", "What model roles are configured?", "Which providers have the biggest catalogs?"],
  usage: ["Break down my cost by model", "Is my prompt activity trending up?", "Which model did I use last?"],
  system: ["Anything stale in omp's cache?", "When was my last backup?", "Summarize my omp config"],
};
const chatSuggestions = () => CHAT_SUGGEST[(location.hash.slice(1).split("/")[0]) || "dashboard"] || CHAT_SUGGEST.dashboard;

/* markdown-lite renderer: GFM tables, headings, ul/ol lists, blockquotes, hr,
   fenced code (+language label), inline bold/italic/strike/code/links, and
   [[kind:target|label]] action buttons rendered in place. */
function chatInline(s) {
  return esc(s)
    .replace(/\[\[(nav|filter|act):([^|\]]+)\|([^\]]+)\]\]/g, '<button class="btn sm ghost chat-act" data-kind="$1" data-target="$2">$3</button>')
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, "$1<i>$2</i>")
    .replace(/~~([^~]+)~~/g, "<s>$1</s>")
    .replace(/\[([^\]]+)\]\((https?:[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
}
function chatMdBlocks(text) {
  const lines = text.split("\n");
  const isRow = (l) => l.trim().startsWith("|");
  const isDiv = (l) => isRow(l) && /^[|\s:-]+$/.test(l.trim()) && l.includes("-");
  const cells = (r) => r.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
  const UL = /^[-*•]\s+/, OL = /^\d+[.)]\s+/, HR = /^(-{3,}|\*{3,}|_{3,})$/;
  const isAct = (l) => { const s = l.trim(); return s && !s.replace(/\[\[(nav|filter|act):[^|\]]+\|[^\]]+\]\]/g, "").trim(); };
  let out = "", i = 0;
  while (i < lines.length) {
    const t = lines[i].trim();
    if (!t) { i++; continue; }
    if (isRow(t) && i + 1 < lines.length && isDiv(lines[i + 1])) {
      const aligns = cells(lines[i + 1]).map((c) => (/^:-+:$/.test(c) ? "center" : /^-+:$/.test(c) ? "right" : ""));
      const td = (tag) => (c, k) => `<${tag}${aligns[k] ? ` style="text-align:${aligns[k]}"` : ""}>${chatInline(c)}</${tag}>`;
      const head = cells(t).map(td("th")).join("");
      i += 2;
      let body = "";
      while (i < lines.length && isRow(lines[i])) { body += `<tr>${cells(lines[i]).map(td("td")).join("")}</tr>`; i++; }
      out += `<div class="md-tbl"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
      continue;
    }
    if (isRow(t)) { out += `<p>${chatInline(t)}</p>`; i++; continue; }
    const hd = /^(#{1,4})\s+(.*)$/.exec(t);
    if (hd) { out += `<div class="h h${hd[1].length}">${chatInline(hd[2])}</div>`; i++; continue; }
    if (HR.test(t)) { out += "<hr>"; i++; continue; }
    if (isAct(t)) {
      const bits = [];
      while (i < lines.length && isAct(lines[i])) { bits.push(chatInline(lines[i].trim())); i++; }
      out += `<div class="chat-btns">${bits.join("")}</div>`;
      continue;
    }
    if (t.startsWith(">")) {
      const q = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) { q.push(lines[i].trim().replace(/^>\s?/, "")); i++; }
      out += `<blockquote>${q.map(chatInline).join("<br>")}</blockquote>`;
      continue;
    }
    if (UL.test(t) || OL.test(t)) {
      const re = UL.test(t) ? UL : OL, tag = UL.test(t) ? "ul" : "ol";
      let items = "";
      while (i < lines.length && re.test(lines[i].trim())) { items += `<li>${chatInline(lines[i].trim().replace(re, ""))}</li>`; i++; }
      out += `<${tag}>${items}</${tag}>`;
      continue;
    }
    const para = [];
    while (i < lines.length) {
      const lt = lines[i].trim();
      if (!lt || isRow(lt) || /^#{1,4}\s/.test(lt) || UL.test(lt) || OL.test(lt) || lt.startsWith(">") || HR.test(lt) || isAct(lt)) break;
      para.push(lt); i++;
    }
    if (!para.length) { i++; continue; }
    out += `<p>${para.map(chatInline).join("<br>")}</p>`;
  }
  return out;
}
function chatMd(src) {
  const blocks = String(src ?? "").split("```");
  let html = "";
  for (let i = 0; i < blocks.length; i++) {
    if (i % 2) {
      const m = /^([\w+-]*)\n?/.exec(blocks[i]);
      const code = blocks[i].slice(m[0].length).replace(/\n$/, "");
      html += `<div class="md-code">${m[1] ? `<span class="lang">${esc(m[1])}</span>` : ""}<pre class="code">${esc(code)}</pre></div>`;
    } else html += chatMdBlocks(blocks[i]);
  }
  return html;
}

function chatTools(tools, live) {
  if (!tools?.length) return "";
  const chip = (t) => `<span class="chat-chip ${t.ok === false ? "bad" : t.ok ? "ok" : "run"}"><i></i>${esc(t.path || t.name || "lookup")}${t.intent ? `<em>${esc(t.intent)}</em>` : ""}</span>`;
  if (live) return `<div class="chat-trace streaming">${tools.map(chip).join("")}</div>`;
  return `<details class="chat-trace"><summary>${tools.length} data lookup${tools.length > 1 ? "s" : ""}</summary>${tools.map(chip).join("")}</details>`;
}

function chatMsgHtml(m, idx) {
  if (m.role === "user") return `<div class="chat-msg user"><div class="bub">${esc(m.content).replace(/\n/g, "<br>")}</div></div>`;
  const meta = m.usage ? `<span class="chat-meta">${m.usage.tokens ? fmt.num(m.usage.tokens) + " tok" : ""}${m.usage.costUsd ? " · $" + m.usage.costUsd.toFixed(4) : ""}</span>` : "";
  return `<div class="chat-msg bot"><div class="mh">${icons.chat}<span>Assistant</span><span class="grow"></span>${meta}<button class="icon-btn sm chat-copy" data-i="${idx}" title="Copy">${icons.copy}</button></div>${chatTools(m.tools)}<div class="md">${chatMd(m.content)}</div></div>`;
}

function chatLiveHtml() {
  const l = chatSess().live;
  if (!l) return "";
  const body = l.content ? `<div class="md">${chatMd(l.content)}</div>` : "";
  const status = l.status || (l.content ? "" : "connecting");
  return `<div class="chat-msg bot streaming" id="chatLive"><div class="mh">${icons.chat}<span>Assistant</span><span class="grow"></span></div>${chatTools(l.tools, true)}${body}${status || !l.content ? `<div class="chat-typing"><span class="dot"></span><span class="dot"></span><span class="dot"></span>${status ? `<i>${esc(status)}…</i>` : ""}</div>` : ""}</div>`;
}

function chatRender() {
  const u = chat.ui;
  if (!u?.msgs?.isConnected) return;
  const sess = chatSess();
  const empty = !sess.msgs.length && !sess.live;
  u.root.classList.toggle("zero", empty);
  u.msgs.innerHTML = (empty
    ? `<div class="chat-hello">${icons.chat}<b>omp-lb assistant</b><p>I can analyze everything this dashboard sees — quota &amp; accounts, cost per model, your full session history — and take you straight to it.</p></div>`
    : sess.msgs.map(chatMsgHtml).join("")) + chatLiveHtml() +
    (sess.err ? `<div class="chat-msg err"><span>${esc(sess.err)}</span><button class="btn sm" id="chatRetry">Retry</button></div>` : "");
  if (u.sug) { u.sug.classList.toggle("hidden", !empty); if (empty) u.sug.innerHTML = chatSuggestions().map((s) => `<button class="chip">${esc(s)}</button>`).join(""); }
  if (u.send) { u.send.innerHTML = chatBusy(sess) ? icons.stop : icons.send; u.send.title = chatBusy(sess) ? "Stop" : "Send"; }
  u.msgs.scrollTop = u.msgs.scrollHeight;
  chatRenderRail();
}
let chatRaf = 0;
function chatRenderLive() {
  if (chatRaf) return;
  chatRaf = requestAnimationFrame(() => {
    chatRaf = 0;
    const el = chat.ui?.msgs?.querySelector("#chatLive");
    if (!el) return chatRender();
    el.outerHTML = chatLiveHtml();
    chat.ui.msgs.scrollTop = chat.ui.msgs.scrollHeight;
  });
}

// Keep the picker short: per provider show at most 5 models — ones the user actually
// uses (model_usage recency) and configured roles first, then the newest of each family
// (version-vector sort; dated aliases and -1m/-fast/-mini/-nano/-lite variants dropped).
const CHAT_MODELS_PER_PROVIDER = 5;
const CHAT_MODEL_JUNK = /20\d{6}|(^|-)\d{4}(?=-|$)|-(1m|fast|fast-1m|mini|nano|lite)$/; // dated aliases + size/speed variants
function chatCurate(p, wanted) {
  const vec = (id) => (id.match(/\d+/g) || ["0"]).map((n) => (+n > 99 ? -1 : +n)); // big numbers are sizes, not versions
  const newer = (a, b) => { const va = vec(a.id), vb = vec(b.id); for (let i = 0; i < Math.max(va.length, vb.length); i++) { const d = (vb[i] || 0) - (va[i] || 0); if (d) return d; } return 0; };
  const fam = (id) => id.toLowerCase().replace(/[\d.]+/g, "").replace(/-+/g, "-").replace(/^-|-$/g, "");
  const out = [], seen = new Set(), fams = new Set();
  const push = (m) => { if (m && !seen.has(m.id) && out.length < CHAT_MODELS_PER_PROVIDER) { seen.add(m.id); fams.add(fam(m.id)); out.push(m); } };
  for (const key of wanted) { const m = p.models.find((x) => p.provider + "/" + x.id === key); if (m && !CHAT_MODEL_JUNK.test(m.id)) push(m); }
  const rest = p.models.filter((m) => !seen.has(m.id) && !CHAT_MODEL_JUNK.test(m.id)).sort(newer);
  for (const m of rest) if (!fams.has(fam(m.id))) push(m);
  return out;
}
async function chatLoadModels() {
  if (chat.catalog) return chat.catalog;
  const [cat, o, usg] = await Promise.all([
    api("/api/models"),
    store.overview ? Promise.resolve(store.overview) : store.load(),
    api("/api/usage").catch(() => ({ modelUsage: [] })),
  ]);
  const active = new Set((o.accounts?.list || []).filter((a) => !a.disabled).map((a) => a.provider));
  const wanted = [
    ...(usg.modelUsage || []).slice(0, 15).map((u) => u.modelKey),
    ...Object.values(cat.roles || {}).map((r) => String(r).replace(/:[a-z]+$/, "")),
  ];
  let provs = cat.providers.filter((p) => active.has(p.provider) && p.models.length);
  if (!provs.length) provs = cat.providers.filter((p) => p.models.length);
  provs = provs.map((p) => ({ provider: p.provider, models: chatCurate(p, wanted) })).filter((p) => p.models.length);
  chat.catalog = { provs, def: cat.roles?.default || null };
  return chat.catalog;
}
function chatFillModels(sel, { provs, def }) {
  sel.innerHTML = provs.map((p) => `<optgroup label="${esc(p.provider)}">${p.models.map((m) => `<option value="${esc(p.provider + "/" + m.id)}">${esc(m.name || m.id)}</option>`).join("")}</optgroup>`).join("");
  const all = [...sel.options].map((o) => o.value);
  // preference: user's last pick -> sonnet-5 -> configured default role (may carry a :thinking suffix) -> first option
  const sonnet5 = all.find((v) => /\/claude-sonnet-5$/.test(v)) || all.find((v) => /claude-sonnet-5/.test(v));
  const d = (def || "").replace(/:[a-z]+$/, "");
  sel.value = chat.model && all.includes(chat.model) ? chat.model : sonnet5 || (all.includes(d) ? d : all[0] || "");
  chat.model = sel.value;
}

async function chatSend(text, sess = chatSess()) {
  if (sess.abort) { sess.abort.abort(); return; }
  sess.err = null;
  if (text != null) sess.msgs.push({ role: "user", content: text });
  if (!sess.msgs.length || sess.msgs[sess.msgs.length - 1].role !== "user") return;
  sess.live = { content: "", tools: [], status: "" };
  sess.abort = new AbortController();
  chatTouch(sess);
  if (sess.id === chat.active) chatRender();
  else chatRenderRail();
  try {
    const res = await fetch("/api/chat", {
      method: "POST", headers: { "content-type": "application/json" }, signal: sess.abort.signal,
      body: JSON.stringify({ model: chat.model, messages: sess.msgs.map(({ role, content }) => ({ role, content })) }),
    });
    if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).error || "HTTP " + res.status);
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = "", final = null;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        if (!chunk.startsWith("data: ")) continue;
        let ev; try { ev = JSON.parse(chunk.slice(6)); } catch { continue; }
        if (ev.t === "delta") { sess.live.content += ev.text; sess.live.status = ""; }
        else if (ev.t === "status") sess.live.status = ev.text || "";
        else if (ev.t === "tool") { sess.live.tools.push({ path: ev.path, name: ev.name, intent: ev.intent, ok: null }); sess.live.status = ""; }
        else if (ev.t === "tool_end") { const t = sess.live.tools.findLast((x) => x.ok === null); if (t) t.ok = ev.ok !== false; }
        else if (ev.t === "done") final = ev;
        else if (ev.t === "error") throw new Error(ev.message);
        if (sess.id === chat.active) chatRenderLive();
        else chatRenderRail();
      }
    }
    if (!final) throw new Error("stream ended without a reply");
    sess.msgs.push({ role: "assistant", content: final.reply, tools: sess.live.tools, usage: final.usage || null });
  } catch (e) {
    if (e.name === "AbortError") {
      if (sess.live?.content) sess.msgs.push({ role: "assistant", content: sess.live.content + "\n\n*(stopped)*", tools: sess.live.tools });
    } else sess.err = e.message;
  }
  sess.live = null; sess.abort = null;
  chatTouch(sess);
  if (sess.id === chat.active) chatRender();
  else chatRenderRail();
}

function chatAction(kind, target) {
  target = String(target || "").trim();
  const VIEWS = new Set(["dashboard", "accounts", "sessions", "models", "usage", "system", "chat"]);
  if (kind === "nav") {
    const [view, param] = target.split("/", 2);
    if (VIEWS.has(view)) navigate(view, param || undefined);
  } else if (kind === "filter") {
    const [view, qs] = target.split("?", 2);
    const q = new URLSearchParams(qs || "").get("q") || "";
    if (view === "sessions" && q) navigate("sessions", "q=" + q);
  } else if (kind === "act") {
    if (target === "backup") return actions.backup();
    const m = /^(disable|enable|keep-only)\/(\d+)(?::(.+))?$/.exec(target);
    if (m) actions.account(m[1], Number(m[2]), m[3]);
  }
}

/* Shared chat surface: same markup, events, and state for widget and Chat view. */
function chatSurface(mode) {
  const extras = (mode === "widget"
    ? `<button class="icon-btn sm" data-chat="max" title="Expand">${icons.expand}</button><button class="icon-btn sm" data-chat="new" title="New chat">${icons.plus}</button><button class="icon-btn sm" data-chat="close" title="Close">${icons.x}</button>`
    : `<button class="icon-btn sm" data-chat="new" title="New chat">${icons.plus}</button>`);
  return `<div class="chat-head">${icons.chat}<b>Assistant</b><span class="grow"></span><select class="input" data-chat="model" title="Model"></select>${extras}</div>
    <div class="chat-msgs" data-chat="msgs"></div>
    <div class="chat-sug hidden" data-chat="sug"></div>
    <div class="chat-foot"><textarea class="input" data-chat="inp" rows="1" placeholder="Ask about quota, cost, sessions, models…"></textarea><button class="btn primary chat-send" data-chat="send" title="Send">${icons.send}</button></div>`;
}
function chatAttach(root) {
  const q = (n) => root.querySelector(`[data-chat="${n}"]`);
  chat.ui = { root, msgs: q("msgs"), sug: q("sug"), sel: q("model"), inp: q("inp"), send: q("send") };
  chatRender();
  chatLoadModels().then((c) => chat.ui?.sel?.isConnected && chatFillModels(chat.ui.sel, c)).catch((e) => { chatSess().err = "models: " + e.message; chatRender(); });
}
function chatSubmit() {
  const i = chat.ui?.inp;
  if (!i) return;
  const sess = chatSess();
  const v = i.value.trim();
  if (!v && !chatBusy(sess)) return;
  i.value = ""; i.style.height = "";
  chatSend(chatBusy(sess) ? undefined : v, sess);
}
function chatWire(root) {
  root.addEventListener("click", (e) => {
    const del = e.target.closest("[data-del]");
    if (del) { e.preventDefault(); e.stopPropagation(); return chatDelete(del.dataset.del); }
    const sid = e.target.closest("[data-sid]");
    if (sid) return chatSwitch(sid.dataset.sid);
    const btn = e.target.closest("[data-chat]");
    if (btn) {
      const k = btn.dataset.chat;
      if (k === "send") return chatSubmit();
      if (k === "new") return chatNew();
      if (k === "max") { chat.max = !chat.max; root.classList.toggle("max", chat.max); return; }
      if (k === "close") return chatWidgetToggle(false);
    }
    const act = e.target.closest(".chat-act");
    if (act) return chatAction(act.dataset.kind, act.dataset.target);
    const sug = e.target.closest(".chat-sug .chip");
    if (sug && !chatBusy()) return chatSend(sug.textContent);
    const cp = e.target.closest(".chat-copy");
    if (cp) { navigator.clipboard?.writeText(chatSess().msgs[+cp.dataset.i]?.content || "").then(() => toast("copied")); return; }
    if (e.target.closest("#chatRetry")) { chatSess().err = null; chatSend(); }
  });
  root.addEventListener("keydown", (e) => { if (e.target.dataset?.chat === "inp" && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); chatSubmit(); } });
  root.addEventListener("input", (e) => { if (e.target.dataset?.chat === "inp") { e.target.style.height = ""; e.target.style.height = Math.min(e.target.scrollHeight, 110) + "px"; } });
  root.addEventListener("change", (e) => { if (e.target.dataset?.chat === "model") { chat.model = e.target.value; chatPersist(); } });
}
let chatDock = null, chatPanel = null;
function chatWidgetToggle(open) {
  chat.open = open ?? !chat.open;
  chatPanel.classList.toggle("hidden", !chat.open);
  chatDock.querySelector(".chat-fab").classList.toggle("on", chat.open);
  if (chat.open) { chatAttach(chatPanel); chat.ui.inp.focus(); }
}
function initChat() {
  chatDock = document.createElement("div");
  chatDock.id = "chatDock";
  chatDock.innerHTML = `<div class="chat-panel hidden" id="chatPanel">${chatSurface("widget")}</div><button class="chat-fab" id="chatFab" title="Assistant (also: Chat tab)">${icons.chat}</button>`;
  document.body.appendChild(chatDock);
  chatPanel = chatDock.querySelector("#chatPanel");
  chatWire(chatPanel);
  chatDock.querySelector(".chat-fab").onclick = () => chatWidgetToggle();
}
// Full-page surface for views/chat.js — shares state, history, and stream with the widget.
export function mountChat(root, param) {
  const page = root.querySelector("#chatPage") || root;
  const rail = root.querySelector("#chatRail");
  if (rail) { chat.rail = rail; chatWire(rail); }
  page.innerHTML = chatSurface("page");
  chatWire(page);
  if (param && chat.sessions.some((s) => s.id === param)) chat.active = param;
  chatAttach(page);
  chatSetHash(chat.active);
  chat.ui.inp.focus();
}

/* ---------------- boot ---------------- */
async function reload() { await store.load(true); await refreshStatusbar(); await route(); toast("quota refreshed"); }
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
  document.getElementById("cmdkBtn").onclick = () => palToggle(true);
  addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); palToggle(); }
    else if (e.key === "Escape" && pal.open) palToggle(false);
  });
  initChat();
  store.load().then(refreshStatusbar).finally(() => { if (!location.hash) location.hash = "#dashboard"; else route(); });
  setInterval(() => store.load().then(refreshStatusbar).catch(() => {}), 30000);
}
boot();
