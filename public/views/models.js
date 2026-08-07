// Models: omp's discovered model catalog per provider, configured roles, and custom providers (models.yml).
import { api, fmt, ui, icons } from "../app.js";

let data = null;     // last fetched /api/models payload
let term = "";       // live search term, preserved across re-renders

const ROLES = [["default", "Default"], ["slow", "Slow"], ["plan", "Plan"]];

function rolesCard(roles) {
  const pairs = ROLES.map(([key, label]) => {
    const v = roles?.[key];
    return [label, v ? `<span class="chip mono">${fmt.esc(v)}</span>` : "—"];
  });
  return ui.card({ title: "Model roles", sub: "Configured role → model", body: `<div class="card-b">${ui.kv(pairs)}</div>` });
}

function modelMatches(m, q) {
  if (!q) return true;
  return (m.id || "").toLowerCase().includes(q) || (m.name || "").toLowerCase().includes(q);
}

function providerCard(p, i, q) {
  const models = (p.models || []).filter((m) => modelMatches(m, q));
  if (q && models.length === 0) return "";
  const rows = models.map((m) => ({
    cells: [
      `<div><b>${fmt.esc(m.name || m.id)}</b><div class="mono trunc" style="color:var(--mut);font-size:12px;margin-top:2px">${fmt.esc(m.id)}</div></div>`,
      `<span class="tnum">${fmt.num(m.contextWindow)}</span>`,
      `<span class="tnum">${fmt.num(m.maxTokens)}</span>`,
      m.reasoning ? ui.badge("green", "reasoning") : "—",
      m.api ? `<span class="chip mono">${fmt.esc(m.api)}</span>` : "—",
    ],
  }));
  const swatch = `<span class="sw" style="width:9px;height:9px;border-radius:3px;background:${ui.providerColor(p.provider, i)}"></span>`;
  const authBadge = p.authoritative ? ui.badge("green", "authoritative") : ui.badge("zinc", "cached");
  const body = rows.length
    ? ui.table({ head: ["Model", "Context", "Max out", "Reasoning", "API"], rows })
    : ui.empty("No models for this provider.");
  return `<div class="card">
    <div class="card-h">${swatch}<span class="t">${fmt.esc(p.provider)}</span><span class="s">${models.length} models</span><span class="grow"></span>${authBadge}${ui.badge("zinc", "synced " + fmt.relSec(p.updatedAt))}</div>
    ${body}
  </div>`;
}

function providersHtml() {
  const q = term.trim().toLowerCase();
  const cards = (data?.providers || []).map((p, i) => providerCard(p, i, q)).filter(Boolean).join("");
  return cards || ui.empty("No models match your search.", icons.models);
}

export async function render() {
  data = await api("/api/models");
  term = term || "";
  const yml = data.modelsYml
    ? `<div class="card-b"><pre class="code">${fmt.esc(data.modelsYml)}</pre></div>`
    : ui.empty("No custom providers configured (models.yml is empty).", icons.layers);
  return `${ui.page("Models", "Model catalog omp discovered per provider, plus your configured roles.")}
    ${rolesCard(data.roles)}
    <div class="search" style="margin:14px 0">${icons.search}<input class="input" id="modelSearch" placeholder="Filter models by id or name…" value="${fmt.esc(term)}"></div>
    <div class="grid" id="modelProviders" style="gap:14px">${providersHtml()}</div>
    <h2 class="sect-lbl" style="margin:24px 0 12px">Custom providers (models.yml)</h2>
    ${ui.card({ title: "models.yml", sub: "User-defined providers and models", body: yml })}`;
}

export function mount(root) {
  const input = root.querySelector("#modelSearch");
  const panel = root.querySelector("#modelProviders");
  input?.addEventListener("input", (e) => {
    term = e.target.value;
    if (panel) panel.innerHTML = providersHtml();
  });
}
