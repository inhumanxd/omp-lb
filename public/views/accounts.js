// Accounts: list ↔ detail with omp's cached quota, token status, and management actions.
import { fmt, ui, icons, store, actions, navigate, acctName, accountStatus, quotaBars, providerLabel, healthRank } from "../app.js";

const filters = { q: "", provider: "all", status: "all" };

function match(a) {
  if (filters.provider !== "all" && a.provider !== filters.provider) return false;
  if (filters.status === "active" && a.disabled) return false;
  if (filters.status === "disabled" && !a.disabled) return false;
  if (filters.status === "limited" && accountStatus(a).label !== "limited") return false;
  const q = filters.q.trim().toLowerCase();
  if (q && !acctName(a).toLowerCase().includes(q) && !a.provider.includes(q) && !providerLabel(a.provider).toLowerCase().includes(q)) return false;
  return true;
}

function listItem(a, i, sel) {
  const st = accountStatus(a);
  return `<button class="list-item ${a.disabled ? "dim" : ""} ${a.id === sel ? "sel" : ""}" data-sel="${a.id}">
    <div class="li1"><span class="em pii">${fmt.esc(acctName(a))}</span>${ui.badge(st.kind, st.label)}</div>
    <div class="li2"><span class="sw" style="width:8px;height:8px;border-radius:2px;background:${ui.providerColor(a.provider, i)}"></span>${fmt.esc(providerLabel(a.provider))} · ${fmt.esc(a.type)}</div>
    ${ui.bar((a.quota?.[0]?.remainingFraction ?? (a.disabled ? 0 : 1)), a.disabled ? "var(--zinc)" : undefined)}
  </button>`;
}

function detail(a) {
  if (!a) return ui.empty("Select an account to inspect.", icons.accounts);
  const st = accountStatus(a);
  const tokenBadge = a.expires == null ? ui.badge("zinc", "no expiry") : ui.badge(a.expired ? "red" : a.expires - Date.now() < 36e5 ? "amber" : "green", "token " + fmt.rel(a.expires));
  return `
    <div class="card-h"><span class="t pii">${fmt.esc(acctName(a))}</span><span class="grow"></span>${ui.badge(st.kind, st.label)}${tokenBadge}</div>
    <div class="card-b"><div class="sect-lbl">Quota${a.quotaError ? " · re-login to refresh" : (a.quotaFetchedAt ? " · " + fmt.rel(a.quotaFetchedAt) : "")}</div>${quotaBars(a.quota)}</div>
    <div class="card-b" style="border-top:1px solid var(--border)"><div class="sect-lbl">Identity</div>${ui.kv([
      ["Provider", fmt.esc(a.provider)], ["Type", fmt.esc(a.type)], ["Email", `<span class="pii">${fmt.esc(a.email || "—")}</span>`],
      ["Account ID", fmt.esc(a.accountId || "—"), true], ["Identity key", fmt.esc(a.identityKey || "—"), true], ["Row id", String(a.id)],
    ])}</div>
    <div class="card-b" style="border-top:1px solid var(--border)"><div class="sect-lbl">Token status</div>${ui.kv([
      ["Access", a.hasAccess ? `<span class="mono">${fmt.esc(a.accessMasked)}</span> · ${a.expired ? "expired" : "valid"} (${fmt.rel(a.expires)})` : "—"],
      ["Refresh", a.hasRefresh ? "stored" : "none"], ["Expires", fmt.date(a.expires)],
      ["Created", fmt.dateSec(a.createdAt)], ["Updated", fmt.dateSec(a.updatedAt)],
      a.disabledCause ? ["Disabled cause", fmt.esc(a.disabledCause)] : null,
    ])}</div>
    <div class="detail-actions">
      ${a.disabled
        ? `<button class="btn primary" data-act="enable" data-id="${a.id}">${icons.power}Enable</button>`
        : `<button class="btn warn" data-act="disable" data-id="${a.id}">${icons.power}Disable</button>
           <button class="btn" data-act="keep-only" data-id="${a.id}" data-prov="${fmt.esc(a.provider)}">${icons.check}Use only this</button>`}
      <button class="btn" data-act="reveal" data-id="${a.id}">${icons.copy}Copy token</button>
      <span class="grow" style="flex:1"></span>
      <button class="btn danger" data-act="delete" data-id="${a.id}">${icons.trash}Remove</button>
    </div>`;
}

export async function render(param) {
  if (!store.overview) await store.load();
  const accounts = store.accounts;
  const provs = [...new Set(accounts.map((a) => a.provider))];
  const sel = param ? Number(param) : (accounts[0]?.id ?? null);
  const list = accounts.filter(match).sort((a, b) => healthRank(a) - healthRank(b) || acctName(a).localeCompare(acctName(b)));
  return `${ui.page("Accounts", "Manage logged-in credentials across providers. Quota comes from omp's own usage cache.")}
    <div class="split">
      <div>
        <div class="grid" style="gap:8px;margin-bottom:10px">
          <div class="search">${icons.search}<input class="input" id="accSearch" placeholder="Search accounts…" value="${fmt.esc(filters.q)}"></div>
          <div class="row" style="gap:8px">
            <select class="input" id="accProvider"><option value="all">All providers</option>${provs.map((p) => `<option value="${fmt.esc(p)}" ${filters.provider === p ? "selected" : ""}>${fmt.esc(providerLabel(p))}</option>`).join("")}</select>
            <select class="input" id="accStatus">${["all", "limited", "active", "disabled"].map((s) => `<option value="${s}" ${filters.status === s ? "selected" : ""}>${s === "all" ? "All statuses" : s[0].toUpperCase() + s.slice(1)}</option>`).join("")}</select>
          </div>
        </div>
        <div class="list" id="accList">${list.map((a, i) => listItem(a, i, sel)).join("") || ui.empty("No matches.")}</div>
      </div>
      <div class="card" id="accDetail">${detail(accounts.find((a) => a.id === sel))}</div>
    </div>`;
}

export function mount(root, param) {
  const reList = () => {
    const accounts = store.accounts, provs = [...new Set(accounts.map((a) => a.provider))];
    const selId = param ? Number(param) : (accounts[0]?.id ?? null);
    root.querySelector("#accList").innerHTML = accounts.filter(match).sort((a, b) => healthRank(a) - healthRank(b) || acctName(a).localeCompare(acctName(b))).map((a, i) => listItem(a, i, selId)).join("") || ui.empty("No matches.");
  };
  root.querySelector("#accSearch")?.addEventListener("input", (e) => { filters.q = e.target.value; reList(); });
  root.querySelector("#accProvider")?.addEventListener("change", (e) => { filters.provider = e.target.value; reList(); });
  root.querySelector("#accStatus")?.addEventListener("change", (e) => { filters.status = e.target.value; reList(); });
  root.addEventListener("click", async (e) => {
    const li = e.target.closest("[data-sel]"); if (li) return navigate("accounts", li.dataset.sel);
    const act = e.target.closest("[data-act]"); if (act) await actions.account(act.dataset.act, Number(act.dataset.id), act.dataset.prov);
  });
}
