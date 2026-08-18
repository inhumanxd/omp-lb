// Usage: spend over a selectable date range/granularity, by model, activity, and per-account quota.
import { api, fmt, ui, icons, navigate, acctName, accountStatus, quotaBars, providerLabel, healthRank } from "../app.js";

const LS = "omp-lb-usage";
const RANGES = [["7D", 7], ["30D", 30], ["90D", 90], ["1Y", 365], ["All", null]];
const GROUPS = ["day", "week", "month"];
let state = load();
let DATA = null, ACCTS = [];

function load() { try { return { range: "30D", group: "day", from: "", to: "", ...JSON.parse(localStorage.getItem(LS) || "{}") }; } catch { return { range: "30D", group: "day", from: "", to: "" }; } }
function save() { localStorage.setItem(LS, JSON.stringify(state)); }

const dstr = (d) => d.toISOString().slice(0, 10);
const today = () => dstr(new Date());
function daysAgo(n) { const d = new Date(); d.setUTCDate(d.getUTCDate() - (n - 1)); return dstr(d); }
const isCustom = () => !!(state.from && state.to);
function bounds() {
  if (isCustom()) return { from: state.from < state.to ? state.from : state.to, to: state.from < state.to ? state.to : state.from };
  const r = RANGES.find((x) => x[0] === state.range);
  if (!r || r[1] == null) return { from: (DATA?.daily?.[0]?.day) || null, to: today() };
  return { from: daysAgo(r[1]), to: today() };
}
function spanDays() { const b = bounds(); if (!b.from) return 9999; return Math.round((Date.parse(b.to) - Date.parse(b.from)) / 86400000) + 1; }
function autoGroup() { const s = spanDays(); return s <= 45 ? "day" : s <= 370 ? "week" : "month"; }

function filteredDays() { const { from, to } = bounds(); return (DATA?.daily || []).filter((d) => (!from || d.day >= from) && (!to || d.day <= to)); }
function aggregate(days) {
  const t = { total: 0, output: 0, input: 0, cacheRead: 0, cacheWrite: 0, tokens: 0, messages: 0, prompts: 0 };
  const models = new Map();
  for (const d of days) {
    t.total += d.cost; t.output += d.output; t.input += d.input; t.cacheRead += d.cacheRead; t.cacheWrite += d.cacheWrite; t.tokens += d.tokens; t.messages += d.messages; t.prompts += d.prompts || 0;
    for (const [m, v] of Object.entries(d.models || {})) { const e = models.get(m) || { model: m, cost: 0, tokens: 0, messages: 0 }; e.cost += v.cost; e.tokens += v.tokens; e.messages += v.messages; models.set(m, e); }
  }
  return { ...t, models: [...models.values()].sort((a, b) => b.cost - a.cost) };
}
function weekStart(day) { const d = new Date(day + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return dstr(d); }
function buckets(days, g) {
  const m = new Map();
  for (const d of days) {
    const k = g === "month" ? d.day.slice(0, 7) : g === "week" ? weekStart(d.day) : d.day;
    const label = g === "month" ? k.slice(2) : k.slice(5);
    const e = m.get(k) || { key: k, label, cost: 0, prompts: 0 }; e.cost += d.cost; e.prompts += d.prompts || 0; m.set(k, e);
  }
  return [...m.values()].sort((a, b) => a.key.localeCompare(b.key));
}

function barChart(points, fmtVal, empty) {
  if (!points.length) return ui.empty(empty || "No data in range.", icons.usage);
  const max = Math.max(...points.map((p) => p.value), 1e-9);
  const W = 720, H = 150, pad = 24, n = points.length, bw = (W - pad * 2) / n;
  const bars = points.map((p, i) => {
    const h = (p.value / max) * (H - pad * 2), x = pad + i * bw, y = H - pad - h;
    return `<rect x="${(x + bw * 0.15).toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(1, bw * 0.7).toFixed(1)}" height="${Math.max(p.value > 0 ? 1.5 : 0, h).toFixed(1)}" rx="2" fill="var(--primary)"><title>${fmt.esc(p.label)}: ${fmt.esc(fmtVal(p.value))}</title></rect>`;
  }).join("");
  const idx = [...new Set([0, Math.floor(n / 2), n - 1])];
  const labels = idx.map((i) => `<text x="${(pad + i * bw + bw / 2).toFixed(1)}" y="${H - 7}" text-anchor="middle" font-size="9" fill="var(--mut)">${fmt.esc(points[i].label)}</text>`).join("");
  return `<div class="card-b"><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block"><text x="${pad}" y="14" font-size="10" fill="var(--mut)">max ${fmt.esc(fmtVal(max))}</text>${bars}${labels}</svg></div>`;
}

function dynamic() {
  const days = filteredDays();
  const a = aggregate(days);
  const b = bounds();
  const rangeLabel = isCustom() ? `${b.from} → ${b.to}` : (state.range === "All" ? "all time" : "last " + state.range);
  const stats = `<div class="grid cols-4">
    ${ui.statCard({ label: "Spend", value: fmt.usd(a.total), meta: `${fmt.num(a.messages)} msgs · ${rangeLabel}`, icon: icons.usage, accent: "var(--green)" })}
    ${ui.statCard({ label: "Output", value: fmt.usd(a.output), meta: "billed output", icon: icons.check, accent: "var(--violet)" })}
    ${ui.statCard({ label: "Input + cache", value: fmt.usd(a.input + a.cacheRead + a.cacheWrite), meta: `cache-read ${fmt.usd(a.cacheRead)}`, icon: icons.database, accent: "var(--sky)" })}
    ${ui.statCard({ label: "Tokens", value: fmt.num(a.tokens), meta: `${fmt.num(a.prompts)} prompts`, icon: icons.layers, accent: "var(--primary)" })}
  </div>`;
  const spendChart = ui.card({ title: "Spend", sub: `by ${state.group}`, body: barChart(buckets(days, state.group).map((x) => ({ label: x.label, value: x.cost })), (v) => fmt.usd(v), "No spend in range.") });
  const actChart = ui.card({ title: "Prompts", sub: `by ${state.group}`, body: barChart(buckets(days, state.group).map((x) => ({ label: x.label, value: x.prompts })), (v) => String(Math.round(v)), "No prompts in range.") });
  const modelCard = ui.card({ title: "Spend by model", sub: `${a.models.length} models`, body: a.models.length
    ? ui.table({ head: ["Model", "Cost", "Tokens", "Messages"], rows: a.models.map((m) => ({ cells: [`<span class="mono">${fmt.esc(m.model)}</span>`, `<b style="color:var(--green)">${fmt.usd(m.cost)}</b>`, `<span class="tnum">${fmt.num(m.tokens)}</span>`, `<span class="tnum">${fmt.num(m.messages)}</span>`] })) })
    : ui.empty("No spend in range.") });
  return stats + `<div style="margin-top:14px">${spendChart}</div><div style="margin-top:14px">${modelCard}</div><div style="margin-top:14px">${actChart}</div>`;
}

function filterBar() {
  const cust = isCustom();
  return `<div class="card pad" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:14px">
    <div class="seg" id="u-range">${RANGES.map(([l]) => `<button data-range="${l}" class="${!cust && state.range === l ? "active" : ""}">${l}</button>`).join("")}</div>
    <span style="color:var(--faint);font-size:12px">or</span>
    <input type="date" class="input" id="u-from" style="width:auto" value="${state.from}">
    <span style="color:var(--faint)">–</span>
    <input type="date" class="input" id="u-to" style="width:auto" value="${state.to}">
    <button class="btn sm ghost" id="u-clear" style="${cust ? "" : "display:none"}">clear</button>
    <span class="grow"></span>
    <span style="color:var(--faint);font-size:12px">group</span>
    <div class="seg" id="u-group">${GROUPS.map((g) => `<button data-group="${g}" class="${state.group === g ? "active" : ""}">${g[0].toUpperCase() + g.slice(1)}</button>`).join("")}</div>
  </div>`;
}

function accountCard(a, i) {
  const st = accountStatus(a);
  return `<div class="card pad hoverable" data-go="${a.id}" style="cursor:pointer">
    <div class="row"><span class="sw" style="width:9px;height:9px;border-radius:3px;background:${ui.providerColor(a.provider, i)}"></span>
      <b class="pii trunc" style="flex:1">${fmt.esc(acctName(a))}</b>${ui.badge(st.kind, st.label)}</div>
    <div style="color:var(--mut);font-size:12px;margin:6px 0 12px">${fmt.esc(providerLabel(a.provider))}${a.quotaFetchedAt ? " · updated " + fmt.rel(a.quotaFetchedAt) : ""}</div>
    ${quotaBars(a.quota)}
  </div>`;
}

export async function render() {
  const [u, cost] = await Promise.all([api("/api/usage"), api("/api/cost")]);
  DATA = cost; ACCTS = u.accounts || [];
  return `${ui.page("Usage", "Spend over time — pick a range and granularity.")}
    ${filterBar()}
    <div id="u-dyn">${dynamic()}</div>
    <div class="note" style="margin-top:12px">${icons.usage} Real spend recorded by omp per assistant message (incl. subagents). Quota below is live, not range-filtered.</div>
    <h2 class="sect-lbl" style="margin:24px 0 12px">Account quota</h2>
    <div class="grid cols-2">${[...ACCTS].sort((a, b) => healthRank(a) - healthRank(b) || acctName(a).localeCompare(acctName(b))).map((a, i) => accountCard(a, i)).join("") || ui.empty("No accounts.")}</div>`;
}

export function mount(root) {
  const apply = () => {
    save();
    root.querySelector("#u-dyn").innerHTML = dynamic();
    const cust = isCustom();
    root.querySelectorAll("#u-range button").forEach((b) => b.classList.toggle("active", !cust && b.dataset.range === state.range));
    root.querySelectorAll("#u-group button").forEach((b) => b.classList.toggle("active", b.dataset.group === state.group));
    const f = root.querySelector("#u-from"), t = root.querySelector("#u-to"); if (f && f.value !== state.from) f.value = state.from; if (t && t.value !== state.to) t.value = state.to;
    const clr = root.querySelector("#u-clear"); if (clr) clr.style.display = cust ? "" : "none";
  };
  root.addEventListener("click", (e) => {
    const r = e.target.closest("#u-range button"); if (r) { state.range = r.dataset.range; state.from = ""; state.to = ""; state.group = autoGroup(); return apply(); }
    const g = e.target.closest("#u-group button"); if (g) { state.group = g.dataset.group; return apply(); }
    if (e.target.closest("#u-clear")) { state.from = ""; state.to = ""; return apply(); }
    const go = e.target.closest("[data-go]"); if (go) navigate("accounts", go.dataset.go);
  });
  root.addEventListener("change", (e) => {
    if (e.target.id === "u-from") { state.from = e.target.value; if (isCustom()) state.group = autoGroup(); return apply(); }
    if (e.target.id === "u-to") { state.to = e.target.value; if (isCustom()) state.group = autoGroup(); return apply(); }
  });
}
