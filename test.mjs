// End-to-end test against a server pointed at a TEMP copy of ~/.omp/agent (never live data).
// Usage: OMP_LB_PORT=8799 node test.mjs
const BASE = `http://127.0.0.1:${process.env.OMP_LB_PORT || 8799}`;
const get = async (p) => (await fetch(BASE + p)).json();
const post = async (p, b) => (await fetch(BASE + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) })).json();

let fails = 0;
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"}  ${m}`); if (!c) fails++; };

// ---- reads ----
const ov = await get("/api/overview");
ok(ov.accounts.total > 0, `overview: ${ov.accounts.total} accounts, ${ov.accounts.active} active`);
ok(ov.has.history && ov.has.models, `overview: history=${ov.has.history} models=${ov.has.models}`);
ok(ov.sessions.total > 0, `overview: ${ov.sessions.total} sessions / ${ov.sessions.prompts} prompts`);
ok(typeof ov.roles.default === "string", `overview: default role = ${ov.roles.default}`);

const acc = await get("/api/accounts");
const anth = acc.accounts.filter((a) => a.provider === "anthropic");
ok(anth.length >= 1, `accounts: ${anth.length} anthropic`);
ok(acc.accounts.some((a) => (a.quota || []).length > 0), `accounts: at least one has cached quota windows`);

const ses = await get("/api/sessions?limit=5");
ok(ses.sessions.length > 0 && ses.total > 0, `sessions: ${ses.sessions.length} listed / ${ses.total} total`);
const s0 = ses.sessions[0];
ok(typeof s0.id === "string" && s0.counts && Array.isArray(s0.models), `session has id, counts, models`);
const det = await get("/api/sessions/" + encodeURIComponent(s0.id));
ok(det.summary && det.messages.length > 0, `session detail: ${det.messages.length} messages (${det.totalRecords} records)`);
const srch = await get("/api/search?q=" + encodeURIComponent("the"));
ok(Array.isArray(srch.results) && (!srch.results.length || srch.results[0].sessionId), `search: ${srch.results.length} results, linked to sessions`);
const cst = await get("/api/cost");
ok(cst.total >= 0 && Array.isArray(cst.byModel), `cost: $${cst.total.toFixed(2)} across ${cst.sessions} sessions`);

const mdl = await get("/api/models");
ok(mdl.providers.length > 0, `models: ${mdl.providers.length} providers, ${mdl.providers[0]?.models.length} in first`);
ok(mdl.providers.every((p) => p.updatedAt == null || p.updatedAt < 2e10), `models: updatedAt normalized to seconds`);

const usg = await get("/api/usage");
ok(usg.accounts.length > 0 && Array.isArray(usg.activity), `usage: ${usg.accounts.length} accounts, ${usg.activity.length} activity days`);

const cache = await get("/api/cache");
ok(cache.entries.length >= 0, `cache: ${cache.entries.length} entries`);
const cfg = await get("/api/config");
ok(typeof cfg.configYml === "string" && cfg.paths.agentDb, `config: configYml present, paths ok`);

// ---- mutations (on the temp copy) ----
const target = anth[0];
let r = await post("/api/account/disable", { id: target.id });
ok(r.accounts.find((a) => a.id === target.id)?.disabled === true, `disable #${target.id}`);
r = await post("/api/account/enable", { id: target.id });
ok(r.accounts.find((a) => a.id === target.id)?.disabled === false, `enable #${target.id}`);
r = await post("/api/account/keep-only", { id: target.id, provider: "anthropic" });
ok(r.accounts.filter((a) => a.provider === "anthropic" && a.id !== target.id).every((a) => a.disabled), `keep-only disables other anthropic`);
for (const a of r.accounts.filter((a) => a.provider === "anthropic" && a.id !== target.id)) await post("/api/account/enable", { id: a.id });
const rev = await post("/api/account/reveal", { id: target.id });
ok(typeof rev.access === "string" && rev.access.length > 0, `reveal returns token`);

if (cache.entries.length) {
  const cd = await post("/api/cache/delete", { key: cache.entries[0].key });
  ok(cd.entries.length === cache.entries.length - 1, `cache delete one (${cache.entries.length} -> ${cd.entries.length})`);
}
const before = (await get("/api/accounts")).accounts.length;
r = await post("/api/account/delete", { id: target.id });
ok(r.accounts.length === before - 1, `delete removes one (${before} -> ${r.accounts.length})`);
const bk = await post("/api/backup", {});
ok(bk.ok && bk.path, `backup -> ${bk.path.split("/").pop()}`);

console.log(fails ? `\n${fails} FAILED` : "\nALL PASS");
process.exit(fails ? 1 : 0);
