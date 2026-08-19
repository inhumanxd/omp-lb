// Dashboard: overview stats, provider/health donuts, account health cards, recent activity.
import { fmt, ui, icons, store, actions, navigate, acctName, accountStatus, quotaBars, providerLabel, healthRank } from "../app.js";

let dashFilter = "all";

function dashMatch(a) {
  if (dashFilter === "limited") return accountStatus(a).label === "limited";
  if (dashFilter === "active") return !a.disabled;
  if (dashFilter === "disabled") return !!a.disabled;
  return true;
}

function accountCard(x, i) {
  const st = accountStatus(x);
  return `<div class="card pad hoverable">
    <div class="row"><span class="sw" style="width:9px;height:9px;border-radius:3px;background:${ui.providerColor(x.provider, i)}"></span>
      <b class="pii trunc" style="flex:1">${fmt.esc(acctName(x))}</b>${ui.badge(st.kind, st.label)}</div>
    <div class="meta" style="color:var(--mut);font-size:12px;margin:6px 0 12px">${fmt.esc(providerLabel(x.provider))} · ${fmt.esc(x.type)}${x.quotaError ? ` · <span style="color:var(--amber)">re-login to refresh quota</span>` : (x.quotaFetchedAt ? " · " + fmt.rel(x.quotaFetchedAt) : "")}</div>
    ${quotaBars(x.quota, { compact: true })}
    <div class="row" style="margin-top:12px"><span class="grow" style="flex:1"></span>
      ${x.disabled ? `<button class="btn sm primary" data-act="enable" data-id="${x.id}">Enable</button>` : `<button class="btn sm warn" data-act="disable" data-id="${x.id}">Disable</button>`}
      <button class="btn sm" data-go="${x.id}">Details</button></div>
  </div>`;
}

function accountGrid(list) {
  const rows = list.filter(dashMatch).sort((a, b) => healthRank(a) - healthRank(b) || acctName(a).localeCompare(acctName(b)));
  return rows.map(accountCard).join("") || ui.empty("No accounts match this filter.");
}

export async function render() {
  const o = store.overview || (await store.load());
  const a = o.accounts, s = o.sessions;
  const stats = [
    ui.statCard({ label: "Accounts", value: a.total, meta: `${a.active} active · ${a.disabled} disabled`, icon: icons.accounts, accent: "var(--primary)" }),
    ui.statCard({ label: "Providers", value: a.byProvider.length, meta: a.byProvider.map((p) => providerLabel(p.provider)).join(", "), icon: icons.layers, accent: "var(--violet)" }),
    ui.statCard({ label: "Sessions", value: fmt.num(s.total), meta: `${fmt.num(s.prompts)} prompts total`, icon: icons.sessions, accent: "var(--teal)" }),
    ui.statCard({ label: "Prompts · 7d", value: fmt.num(s.last7d), meta: `${o.models.total} models · ${o.models.providers} providers`, icon: icons.usage, accent: "var(--sky)" }),
  ].join("");

  const provDonut = ui.donut(a.byProvider.map((p, i) => ({ label: providerLabel(p.provider), value: p.count, color: ui.providerColor(p.provider, i) })), a.total, "ACCOUNTS");
  const limited = a.list.filter((x) => !x.disabled && accountStatus(x).label === "limited").length;
  const healthDonut = ui.donut([
    { label: "Active", value: a.active - limited, color: "var(--green)" },
    { label: "Rate-limited", value: limited, color: "var(--red)" },
    { label: "Disabled", value: a.disabled, color: "var(--zinc)" },
  ], a.active, "USABLE");

  const chips = ["all", "limited", "active", "disabled"].map((k) =>
    `<button class="chip${dashFilter === k ? " on" : ""}" data-dash-filter="${k}">${k === "all" ? "All" : k[0].toUpperCase() + k.slice(1)}</button>`).join("");

  const recent = s.recent.map((r) => `<button class="list-item" data-session="${fmt.esc(r.sessionId)}">
    <div class="li1"><span class="em clamp2" style="white-space:normal">${fmt.esc(r.prompt).slice(0, 200)}</span></div>
    <div class="li2"><span class="mono trunc">${fmt.esc((r.cwd || "").replace(/^.*\//, "") || r.cwd)}</span><span class="grow" style="flex:1"></span>${icons.clock}${fmt.relSec(r.createdAt)}</div>
  </button>`).join("") || ui.empty("No history yet.");

  return `${ui.page("Dashboard", "omp account health, quota, and recent activity.")}
    <div class="grid cols-4">${stats}</div>
    <div class="grid cols-2" style="margin-top:14px">
      ${ui.card({ title: "Accounts by provider", body: provDonut })}
      ${ui.card({ title: "Account health", body: healthDonut })}
    </div>
    <div class="row" style="margin:24px 0 12px;align-items:center"><h2 class="sect-lbl" style="margin:0">Account health</h2><span class="grow"></span><div class="dash-filters">${chips}</div></div>
    <div class="grid cols-3" id="dashAccounts">${accountGrid(a.list)}</div>
    <h2 class="sect-lbl" style="margin:24px 0 12px">Recent prompts</h2>
    <div class="list" style="max-height:none">${recent}</div>`;
}

export function mount(root) {
  root.addEventListener("click", async (e) => {
    const f = e.target.closest("[data-dash-filter]");
    if (f) {
      dashFilter = f.dataset.dashFilter;
      root.querySelectorAll("[data-dash-filter]").forEach((b) => b.classList.toggle("on", b.dataset.dashFilter === dashFilter));
      const grid = root.querySelector("#dashAccounts");
      if (grid) grid.innerHTML = accountGrid(store.accounts);
      return;
    }
    const go = e.target.closest("[data-go]"); if (go) return navigate("accounts", go.dataset.go);
    const ses = e.target.closest("[data-session]"); if (ses) return navigate("sessions", ses.dataset.session);
    const act = e.target.closest("[data-act]"); if (act) await actions.account(act.dataset.act, Number(act.dataset.id));
  });
}
