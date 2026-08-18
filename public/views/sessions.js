// Sessions: full transcript browser — list with cost/models, detail with the message timeline.
import { api, fmt, ui, icons, navigate } from "../app.js";

let term = "";
const base = (p) => (p || "").replace(/^.*[\/]/, "") || p || "—";
const dur = (ms) => { if (!ms || ms < 0) return null; const s = Math.round(ms / 1000); return s < 60 ? s + "s" : s < 3600 ? Math.round(s / 60) + "m" : (s / 3600).toFixed(1) + "h"; };

function sessionItem(s, sel) {
  const model = s.models?.[0]?.model;
  return `<button class="list-item ${s.id === sel ? "sel" : ""}" data-session="${fmt.esc(s.id)}">
    <div class="li1"><span class="em clamp2" style="white-space:normal">${fmt.esc(s.title || "(untitled)")}</span></div>
    <div class="li2"><span class="mono trunc">${fmt.esc(base(s.slug))}</span><span class="grow"></span>
      ${s.cost ? ui.badge("green", fmt.usd(s.cost)) : ""}<span class="chip">${s.counts.prompts}p</span>${icons.clock}${fmt.rel(s.endedAt)}</div>
    ${model ? `<div class="li2" style="margin:0"><span class="trunc" style="color:var(--faint)">${fmt.esc(model)}${s.subagents.length ? " · " + s.subagents.length + " subagents" : ""}</span></div>` : ""}
  </button>`;
}

function searchItem(r, sel) {
  return `<button class="list-item ${r.sessionId === sel ? "sel" : ""}" data-session="${fmt.esc(r.sessionId)}">
    <div class="li1"><span class="em clamp2" style="white-space:normal">${fmt.esc(r.prompt)}</span></div>
    <div class="li2"><span class="mono trunc">${fmt.esc(base(r.cwd))}</span><span class="grow"></span>${icons.clock}${fmt.relSec(r.createdAt)}</div>
  </button>`;
}

async function leftList(sel) {
  const q = term.trim();
  if (q) {
    const { results } = await api("/api/search?q=" + encodeURIComponent(q));
    return results.map((r) => searchItem(r, sel)).join("") || ui.empty("No matching prompts.", icons.search);
  }
  const { sessions } = await api("/api/sessions?limit=200");
  return sessions.map((s) => sessionItem(s, sel)).join("") || ui.empty("No sessions yet.", icons.sessions);
}

/* ---- timeline renderers ---- */
function evRow(m) { return `<div class="ev"><span>${fmt.esc(m.text)}</span></div>`; }
function userRow(m) {
  return `<div class="msg user"><div class="mh"><span class="who">You</span>${m.images ? ui.badge("violet", m.images + " image" + (m.images > 1 ? "s" : "")) : ""}<span class="grow"></span><span class="mmeta">${fmt.rel(m.ts)}</span></div>
    <div class="mb"><pre class="txt">${fmt.esc(m.text)}</pre></div></div>`;
}
function asstRow(m) {
  const meta = [m.tokens != null ? fmt.num(m.tokens) + " tok" : "", m.cost ? fmt.usd(m.cost) : "", dur(m.duration) || ""].filter(Boolean).map((x) => `<span>${x}</span>`).join("");
  const think = m.thinking ? `<details class="think"><summary>Thinking</summary><pre class="txt" style="color:var(--mut)">${fmt.esc(m.thinking)}</pre></details>` : "";
  const tools = m.tools?.length ? `<div class="toolrow">${m.tools.map((t) => `<span class="toolchip">${icons.system}<b>${fmt.esc(t.name)}</b>${t.intent ? `<span style="color:var(--mut)">${fmt.esc(t.intent)}</span>` : ""}</span>`).join("")}</div>` : "";
  const body = (m.text ? `<pre class="txt">${fmt.esc(m.text)}</pre>` : "") + think + tools;
  return `<div class="msg"><div class="mh"><span class="who">Assistant</span>${m.model ? ui.badge("primary", m.model) : ""}<span class="grow"></span><span class="mmeta">${meta}</span></div>
    ${body ? `<div class="mb">${body}</div>` : ""}</div>`;
}
function toolRow(m) {
  const preview = m.preview ? `<details class="res"><summary>${fmt.bytes(m.size)} result</summary><pre class="txt">${fmt.esc(m.preview)}</pre></details>` : "";
  return `<div class="msg tool"><div class="mh"><span class="tname">${fmt.esc(m.toolName)}</span>${m.isError ? ui.badge("red", "error") : ""}<span class="grow"></span><span class="mmeta">${fmt.bytes(m.size)}</span></div>${preview ? `<div class="mb" style="padding-top:0">${preview}</div>` : ""}</div>`;
}
function row(m) {
  if (m.kind === "event") return evRow(m);
  if (m.kind === "user") return userRow(m);
  if (m.kind === "assistant") return asstRow(m);
  if (m.kind === "tool") return toolRow(m);
  return `<div class="msg"><div class="mh"><span class="who">${fmt.esc(m.kind)}</span></div><div class="mb"><pre class="txt">${fmt.esc(m.text || "")}</pre></div></div>`;
}

async function detail(id) {
  if (!id) return ui.empty("Select a session to open its transcript.", icons.sessions);
  const d = await api("/api/sessions/" + encodeURIComponent(id));
  const s = d.summary;
  if (!s) return ui.empty("Session not found.", icons.sessions);
  const head = `<div class="card-h"><span class="t clamp2" style="white-space:normal">${fmt.esc(s.title || "(untitled)")}</span><span class="grow"></span>${s.cost ? ui.badge("green", fmt.usd(s.cost)) : ""}</div>`;
  const stats = `<div class="card-b"><div class="grid cols-4">
    ${ui.statCard({ label: "Cost", value: fmt.usd(s.cost), meta: `${s.counts.prompts} prompts`, icon: icons.usage, accent: "var(--green)" })}
    ${ui.statCard({ label: "Tokens", value: fmt.num(s.tokens), meta: dur(s.endedAt - s.startedAt) ? "over " + dur(s.endedAt - s.startedAt) : "", icon: icons.layers, accent: "var(--primary)" })}
    ${ui.statCard({ label: "Steps", value: fmt.num(s.counts.assistant), meta: `${s.counts.tools} tool calls`, icon: icons.models, accent: "var(--violet)" })}
    ${ui.statCard({ label: "Subagents", value: s.subagents.length, meta: s.subagentCost ? fmt.usd(s.subagentCost) : "—", icon: icons.accounts, accent: "var(--sky)" })}
  </div></div>`;
  const meta = `<div class="card-b" style="border-top:1px solid var(--border)">${ui.kv([
    ["Session id", fmt.esc(s.id), true], ["Project", fmt.esc(s.slug || "—"), true],
    ["Started", fmt.date(s.startedAt)], ["Ended", fmt.date(s.endedAt)],
    ["Models", s.models.map((m) => `${ui.badge("primary", m.model)} <span style="color:var(--mut)">${fmt.usd(m.cost)}</span>`).join("  ") || "—"],
  ])}</div>`;
  const subs = s.subagents.length ? `<div class="card-b" style="border-top:1px solid var(--border)"><div class="sect-lbl">Subagents</div>${ui.table({ head: ["Agent", "Cost", "Tokens", "Messages"], rows: s.subagents.map((a) => ({ cells: [`<span class="mono">${fmt.esc(a.name)}</span>`, fmt.usd(a.cost), fmt.num(a.tokens), fmt.num(a.messages)] })) })}</div>` : "";
  const note = d.truncated ? `<div class="note" style="margin:12px 0">Showing the latest 1500 of ${fmt.num(d.totalRecords)} records.</div>` : "";
  const timeline = `<div class="card-b" style="border-top:1px solid var(--border)"><div class="sect-lbl">Transcript</div>${note}<div class="tl">${d.messages.map(row).join("")}</div></div>`;
  return head + stats + meta + subs + timeline;
}

// A "q=<term>" param (e.g. from the assistant's filter buttons) prefills the search instead of selecting a session.
function splitParam(param) {
  if (param && param.startsWith("q=")) { term = decodeURIComponent(param.slice(2)); return null; }
  return param || null;
}

export async function render(param) {
  const sel = splitParam(param);
  const [list, det] = await Promise.all([leftList(sel), detail(sel)]);
  return `${ui.page("Sessions", "Full omp transcripts — cost, models, tools, and every message.")}
    <div class="split">
      <div>
        <div class="search" style="margin-bottom:10px">${icons.search}<input class="input" id="sesSearch" placeholder="Search prompts…" value="${fmt.esc(term)}"></div>
        <div class="list" id="sesList">${list}</div>
      </div>
      <div class="card" id="sesDetail">${det}</div>
    </div>`;
}

export function mount(root, param) {
  const sel = splitParam(param);
  let timer;
  root.querySelector("#sesSearch")?.addEventListener("input", (e) => {
    term = e.target.value; clearTimeout(timer);
    timer = setTimeout(async () => { const el = root.querySelector("#sesList"); if (el) el.innerHTML = await leftList(sel); }, 250);
  });
  root.addEventListener("click", (e) => { const it = e.target.closest("[data-session]"); if (it) navigate("sessions", it.dataset.session); });
}
