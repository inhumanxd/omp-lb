#!/usr/bin/env node
// omp-lb — local control panel for omp. Reads ~/.omp/agent/*.db + config; manages credentials.
// Zero dependencies. Requires Node >= 22 (built-in node:sqlite). Modeled on Soju06/codex-lb.
//
//   node server.mjs [--open] [--port N] [--no-backup]
//   OMP_DB=/path/agent.db OMP_LB_PORT=8800 node server.mjs
//
// Binds 127.0.0.1 only. Account writes are preceded by a VACUUM INTO backup in ./backups.

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { execSync, spawn } from "node:child_process";

const VERSION = "1.0.0";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ---- runtime guard --------------------------------------------------------
// node:sqlite landed in v22.5.0 behind --experimental-sqlite and was unflagged in v22.13.0.
const MIN_NODE = "22.13.0";
{
  const [a, b, c] = process.versions.node.split(".").map(Number);
  const [x, y, z] = MIN_NODE.split(".").map(Number);
  if (a < x || (a === x && (b < y || (b === y && c < z)))) {
    console.error(`omp-lb needs Node >= ${MIN_NODE} (for built-in node:sqlite).\nCurrent: Node ${process.versions.node}. Upgrade Node and retry.`);
    process.exit(1);
  }
}
let DatabaseSync;
try {
  ({ DatabaseSync } = await import("node:sqlite"));
} catch (e) {
  console.error(`omp-lb cannot load node:sqlite on Node ${process.versions.node}: ${e.message}\nThis build of Node was compiled without SQLite. Use an official Node >= ${MIN_NODE} build.`);
  process.exit(1);
}

// ---- args / config --------------------------------------------------------
const argv = process.argv.slice(2);
const hasFlag = (f) => argv.includes(f);
const flagVal = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : undefined; };
if (hasFlag("--help") || hasFlag("-h")) {
  console.log(`omp-lb v${VERSION} — local omp control panel

Usage: node server.mjs [options]
  --open            open the dashboard in your browser
  --port N          listen port (default 8787 or $OMP_LB_PORT)
  --no-backup       skip the startup backup
  --version         print version
  --help            this help

Env: OMP_DB (path to agent.db), OMP_LB_PORT, OMP_LB_BACKUP_DIR`);
  process.exit(0);
}
if (hasFlag("--version")) { console.log(VERSION); process.exit(0); }

const rawPort = flagVal("--port") ?? process.env.OMP_LB_PORT ?? "8787";
const PORT = Number(rawPort);
if (!Number.isInteger(PORT) || PORT < 0 || PORT > 65535) {
  console.error(`invalid port: ${rawPort} (expected an integer 0-65535)`);
  process.exit(1);
}
const HOST = "127.0.0.1";
const AGENT_DB = process.env.OMP_DB || path.join(os.homedir(), ".omp", "agent", "agent.db");
const DATA_DIR = path.dirname(AGENT_DB);
const HISTORY_DB = path.join(DATA_DIR, "history.db");
const MODELS_DB = path.join(DATA_DIR, "models.db");
const CONFIG_YML = path.join(DATA_DIR, "config.yml");
const MODELS_YML = path.join(DATA_DIR, "models.yml");
const PUBLIC_DIR = path.join(__dirname, "public");
const BACKUP_DIR = process.env.OMP_LB_BACKUP_DIR || path.join(DATA_DIR, "omp-lb-backups");
const BACKUP_KEEP = 20;

if (!fs.existsSync(AGENT_DB)) {
  console.error(`agent.db not found at ${AGENT_DB}\nIs omp installed? Set OMP_DB=/path/to/agent.db`);
  process.exit(1);
}
try {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
} catch (e) {
  console.error(`cannot create backup dir ${BACKUP_DIR}: ${e.message}\nSet OMP_LB_BACKUP_DIR to a writable path.`);
  process.exit(1);
}

// ---- db handles (agent rw; history/models ro; tolerate missing) -----------
function openDb(p, readOnly) {
  if (!fs.existsSync(p)) return null;
  try {
    const db = new DatabaseSync(p, readOnly ? { readOnly: true } : {});
    db.exec("PRAGMA busy_timeout=4000");
    return db;
  } catch (e) {
    if (readOnly) { try { const db = new DatabaseSync(p); db.exec("PRAGMA busy_timeout=4000"); return db; } catch {} }
    console.error(`warn: cannot open ${path.basename(p)}: ${e.message}`);
    return null;
  }
}
const agentDb = openDb(AGENT_DB, false);
const historyDb = openDb(HISTORY_DB, true);
const modelsDb = openDb(MODELS_DB, true);
const NOW_SQL = "CAST(strftime('%s','now') AS INTEGER)";
const q = (db, sql, ...a) => { try { return db ? db.prepare(sql).all(...a) : []; } catch { return []; } };
const q1 = (db, sql, ...a) => { try { return db ? db.prepare(sql).get(...a) ?? null : null; } catch { return null; } };

// ---- backups --------------------------------------------------------------
function backup() {
  const out = path.join(BACKUP_DIR, `agent-${new Date().toISOString().replace(/[:.]/g, "-")}.db`);
  agentDb.exec(`VACUUM INTO '${out.replace(/'/g, "''")}'`);
  pruneBackups();
  return out;
}
function pruneBackups() {
  try {
    const fl = fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith(".db"))
      .map((f) => ({ f, m: fs.statSync(path.join(BACKUP_DIR, f)).mtimeMs })).sort((a, b) => b.m - a.m);
    for (const { f } of fl.slice(BACKUP_KEEP)) fs.rmSync(path.join(BACKUP_DIR, f), { force: true });
  } catch {}
}
function listBackups() {
  try {
    return fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith(".db")).map((f) => {
      const st = fs.statSync(path.join(BACKUP_DIR, f));
      return { name: f, size: st.size, mtime: st.mtimeMs };
    }).sort((a, b) => b.mtime - a.mtime);
  } catch { return []; }
}

// ---- usage reports (omp's cached quota) -----------------------------------
function normalizeLimit(l) {
  const a = l.amount || {};
  return {
    id: l.id, label: l.label,
    windowId: l.window?.id ?? null, windowLabel: l.window?.label || l.window?.id || null,
    durationMs: l.window?.durationMs ?? null, resetsAt: l.window?.resetsAt ?? null,
    used: a.used ?? null, limit: a.limit ?? null, remaining: a.remaining ?? null,
    remainingFraction: a.remainingFraction ?? null, usedFraction: a.usedFraction ?? null,
    unit: a.unit || null, status: l.status || null,
  };
}
function loadUsageReports() {
  const byAccount = new Map(), byProvider = new Map();
  for (const r of q(agentDb, "SELECT key, value, expires_at FROM cache WHERE key LIKE 'usage_cache:report:%'")) {
    let v; try { v = JSON.parse(r.value)?.value; } catch { continue; }
    if (!v) continue;
    const report = {
      provider: v.provider, fetchedAt: v.fetchedAt ?? null, expiresAt: r.expires_at * 1000 || null,
      limits: Array.isArray(v.limits) ? v.limits.map(normalizeLimit) : [],
    };
    const m = /account:([0-9a-fA-F-]+)/.exec(r.key);
    if (m) { const p = byAccount.get(m[1]); if (!p || (report.fetchedAt ?? 0) > (p.fetchedAt ?? 0)) byAccount.set(m[1], report); }
    const pp = byProvider.get(v.provider); if (!pp || (report.fetchedAt ?? 0) > (pp.fetchedAt ?? 0)) byProvider.set(v.provider, report);
  }
  return { byAccount, byProvider };
}

// ---- accounts -------------------------------------------------------------
function maskToken(t) { if (!t) return null; const s = String(t); return s.length <= 12 ? "••••" : `${s.slice(0, 6)}…${s.slice(-4)}`; }
function listAccounts() {
  const reports = loadUsageReports();
  const rows = q(agentDb, `SELECT id, provider, credential_type, data, disabled_cause, identity_key, created_at, updated_at FROM auth_credentials ORDER BY provider, id`);
  const now = Date.now();
  return rows.map((r) => {
    let d = {}; try { d = JSON.parse(r.data); } catch {}
    const expires = typeof d.expires === "number" ? d.expires : null;
    const report = (d.accountId && reports.byAccount.get(d.accountId)) || reports.byProvider.get(r.provider) || null;
    const quota = (report?.limits || []).slice().sort((a, b) => (a.durationMs ?? 0) - (b.durationMs ?? 0));
    return {
      id: r.id, provider: r.provider, type: r.credential_type,
      email: d.email || null, accountId: d.accountId || null, identityKey: r.identity_key || null,
      disabled: r.disabled_cause != null, disabledCause: r.disabled_cause || null,
      hasAccess: !!d.access, hasRefresh: !!d.refresh, accessMasked: maskToken(d.access), refreshMasked: maskToken(d.refresh),
      expires, expired: expires != null ? expires < now : null,
      createdAt: r.created_at, updatedAt: r.updated_at,
      quota, quotaFetchedAt: report?.fetchedAt ?? null,
    };
  });
}
function disableAcc(id) { backup(); agentDb.prepare(`UPDATE auth_credentials SET disabled_cause=?, updated_at=${NOW_SQL} WHERE id=?`).run("disabled via omp-lb", id); }
function enableAcc(id) { backup(); agentDb.prepare(`UPDATE auth_credentials SET disabled_cause=NULL, updated_at=${NOW_SQL} WHERE id=?`).run(id); }
function removeAcc(id) { backup(); agentDb.prepare("DELETE FROM auth_credentials WHERE id=?").run(id); }
function keepOnly(provider, id) { backup(); agentDb.prepare(`UPDATE auth_credentials SET disabled_cause=?, updated_at=${NOW_SQL} WHERE provider=? AND id<>? AND disabled_cause IS NULL`).run("kept others disabled via omp-lb", provider, id); }
function reveal(id) { let d = {}; const row = q1(agentDb, "SELECT data FROM auth_credentials WHERE id=?", id); try { d = JSON.parse(row?.data); } catch {} return { access: d.access || null, refresh: d.refresh || null }; }

// ---- sessions (full transcripts from ~/.omp/agent/sessions, incl. subagents) ----
const SESSIONS_DIR = path.join(DATA_DIR, "sessions");
let scanCache = null;
const sidFrom = (s) => { const parts = String(s).replace(/\.jsonl$/, "").split("_"); return parts[parts.length - 1]; };
function listSessionFiles() {
  const out = [];
  (function walk(d) { let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of ents) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith(".jsonl")) out.push({ path: p, rel: path.relative(SESSIONS_DIR, p) }); } })(SESSIONS_DIR);
  return out;
}
function scanSessions() {
  const files = listSessionFiles();
  let maxM = 0; for (const f of files) { try { const m = fs.statSync(f.path).mtimeMs; if (m > maxM) maxM = m; } catch {} }
  const sig = files.length + ":" + maxM;
  if (scanCache && (scanCache.sig === sig || Date.now() - scanCache.at < 8000)) return scanCache.data;
  const sessions = new Map();
  const totals = { total: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, tokens: 0, messages: 0 };
  const byModelG = new Map(), dayMap = new Map();
  const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);
  const getDay = (k) => { let d = dayMap.get(k); if (!d) { d = { day: k, cost: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, tokens: 0, messages: 0, prompts: 0, models: {} }; dayMap.set(k, d); } return d; };
  const prompts = [];
  const getS = (id) => { let s = sessions.get(id); if (!s) { s = { id, file: null, slug: null, title: null, startedAt: null, endedAt: null, cost: 0, tokens: 0, counts: { prompts: 0, assistant: 0, tools: 0 }, models: new Map(), subagents: [], subagentCost: 0 }; sessions.set(id, s); } return s; };
  for (const f of files) {
    const segs = f.rel.split(path.sep);
    const isSub = segs.length >= 3;
    const id = isSub ? sidFrom(segs[1]) : sidFrom(segs[segs.length - 1]);
    const s = getS(id);
    let text; try { text = fs.readFileSync(f.path, "utf8"); } catch { continue; }
    let subCost = 0, subTokens = 0, subMsgs = 0;
    for (const line of text.split("\n")) {
      if (!line) continue;
      let o; try { o = JSON.parse(line); } catch { continue; }
      if (o.type !== "message") continue;
      const m = o.message; if (!m || !m.role) continue;
      const tsMs = o.timestamp ? Date.parse(o.timestamp) : null;
      if (!isSub) {
        if (s.slug == null) s.slug = segs[0];
        if (s.file == null) s.file = f.path;
        if (tsMs != null) { if (s.startedAt == null || tsMs < s.startedAt) s.startedAt = tsMs; if (s.endedAt == null || tsMs > s.endedAt) s.endedAt = tsMs; }
        if (m.role === "user" && m.attribution !== "subagent") { s.counts.prompts++; if (tsMs != null) getDay(dayKey(tsMs)).prompts++; const t = (m.content || []).find((c) => c.type === "text"); if (t) { if (s.title == null) s.title = t.text; prompts.push({ sessionId: id, slug: segs[0], text: t.text, ts: tsMs }); } }
        else if (m.role === "assistant") s.counts.assistant++;
        else if (m.role === "toolResult") s.counts.tools++;
      }
      if (m.role === "assistant" && m.usage) {
        const c = m.usage.cost || {}, ct = typeof c.total === "number" ? c.total : 0, tk = m.usage.totalTokens || 0;
        s.cost += ct; s.tokens += tk;
        totals.total += ct; totals.input += c.input || 0; totals.output += c.output || 0; totals.cacheRead += c.cacheRead || 0; totals.cacheWrite += c.cacheWrite || 0; totals.tokens += tk; totals.messages++;
        const model = m.model || "unknown";
        const gm = byModelG.get(model) || { model, cost: 0, tokens: 0, messages: 0 }; gm.cost += ct; gm.tokens += tk; gm.messages++; byModelG.set(model, gm);
        const sm = s.models.get(model) || { model, cost: 0, messages: 0 }; sm.cost += ct; sm.messages++; s.models.set(model, sm);
        if (tsMs != null) { const d = getDay(dayKey(tsMs)); d.cost += ct; d.input += c.input || 0; d.output += c.output || 0; d.cacheRead += c.cacheRead || 0; d.cacheWrite += c.cacheWrite || 0; d.tokens += tk; d.messages++; const dm = d.models[model] || (d.models[model] = { cost: 0, tokens: 0, messages: 0 }); dm.cost += ct; dm.tokens += tk; dm.messages++; }
        if (isSub) { subCost += ct; subTokens += tk; }
      }
      if (isSub) subMsgs++;
    }
    if (isSub) { s.subagentCost += subCost; s.subagents.push({ name: f.rel.split(path.sep).pop().replace(/\.jsonl$/, ""), cost: subCost, tokens: subTokens, messages: subMsgs }); }
  }
  const sessionList = [...sessions.values()].filter((s) => s.file).map((s) => ({
    id: s.id, slug: s.slug, title: s.title, startedAt: s.startedAt, endedAt: s.endedAt, cost: s.cost, tokens: s.tokens, counts: s.counts,
    models: [...s.models.values()].sort((a, b) => b.cost - a.cost), subagents: s.subagents.sort((a, b) => b.cost - a.cost), subagentCost: s.subagentCost,
  })).sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0));
  const data = {
    totals: { ...totals, sessions: sessionList.length, byModel: [...byModelG.values()].sort((a, b) => b.cost - a.cost), daily: [...dayMap.values()].sort((a, b) => a.day.localeCompare(b.day)) },
    sessions: sessionList, prompts, fileById: Object.fromEntries([...sessions.values()].filter((s) => s.file).map((s) => [s.id, s.file])), generatedAt: Date.now(),
  };
  scanCache = { sig, at: Date.now(), data };
  return data;
}
function listSessions({ limit = 60, offset = 0, q: term = "" }) {
  const all = scanSessions().sessions;
  const t = term.trim().toLowerCase();
  const filtered = t ? all.filter((s) => (s.title || "").toLowerCase().includes(t) || (s.slug || "").toLowerCase().includes(t)) : all;
  return { sessions: filtered.slice(offset, offset + limit), total: filtered.length };
}
function parseTimeline(file) {
  let text; try { text = fs.readFileSync(file, "utf8"); } catch { return { messages: [], totalRecords: 0, truncated: false }; }
  const lines = text.split("\n").filter(Boolean);
  const trunc = (s, n) => { s = String(s ?? ""); return s.length > n ? s.slice(0, n) + "…" : s; };
  const out = [];
  for (const line of lines) {
    let o; try { o = JSON.parse(line); } catch { continue; }
    const ts = o.timestamp ? Date.parse(o.timestamp) : null;
    if (o.type === "model_change") { out.push({ kind: "event", ts, text: "Model changed" + (o.model ? " → " + o.model : "") }); continue; }
    if (o.type === "compaction") { out.push({ kind: "event", ts, text: "Context compacted" }); continue; }
    if (o.type !== "message") continue;
    const m = o.message; if (!m || !m.role) continue;
    const content = m.content || [];
    const textParts = content.filter((c) => c.type === "text").map((c) => c.text).join("\n");
    const thinking = content.filter((c) => c.type === "thinking").map((c) => c.thinking).join("\n");
    const tools = content.filter((c) => c.type === "toolCall").map((c) => ({ name: c.name, intent: c.intent || c.arguments?._i || "" }));
    const images = content.filter((c) => c.type === "image").length;
    if (m.role === "assistant") out.push({ kind: "assistant", ts, model: m.model || null, cost: m.usage?.cost?.total ?? null, tokens: m.usage?.totalTokens ?? null, duration: m.duration ?? null, text: trunc(textParts, 1500), thinking: thinking ? trunc(thinking, 400) : null, tools });
    else if (m.role === "toolResult") { const rt = content.filter((c) => c.type === "text").map((c) => c.text).join("\n"); out.push({ kind: "tool", ts, toolName: m.toolName || "tool", isError: !!m.isError, size: rt.length, preview: trunc(rt, 240) }); }
    else if (m.role === "user") out.push({ kind: "user", ts, text: trunc(textParts, 4000), images, subagent: m.attribution === "subagent" });
    else out.push({ kind: m.role, ts, text: trunc(textParts, 1000) });
  }
  const LIMIT = 1500, truncated = out.length > LIMIT;
  return { messages: truncated ? out.slice(out.length - LIMIT) : out, totalRecords: out.length, truncated };
}
function sessionDetail(id) {
  const scan = scanSessions();
  const summary = scan.sessions.find((s) => s.id === id);
  const file = scan.fileById[id];
  if (!summary && !file) return null;
  const tl = file ? parseTimeline(file) : { messages: [], totalRecords: 0, truncated: false };
  return { id, summary: summary || null, ...tl };
}
function searchHistory(term, limit = 80) {
  const t = String(term || "").trim().toLowerCase();
  if (!t) return { results: [] };
  const out = [];
  const prompts = scanSessions().prompts;
  for (let i = prompts.length - 1; i >= 0 && out.length < limit; i--) {
    const p = prompts[i];
    if (p.text && p.text.toLowerCase().includes(t)) out.push({ id: i, prompt: p.text, cwd: p.slug, sessionId: p.sessionId, createdAt: p.ts ? Math.floor(p.ts / 1000) : null });
  }
  return { results: out };
}
function activityByDay(days = 14) {
  if (!historyDb) return [];
  const since = Math.floor(Date.now() / 1000) - days * 86400;
  return q(historyDb, `SELECT strftime('%Y-%m-%d', created_at, 'unixepoch', 'localtime') day, COUNT(*) n FROM history WHERE created_at>=? GROUP BY day ORDER BY day`, since);
}

// ---- cost (omp's own per-message accounting, aggregated by the session scanner) ----
function costReport() { return scanSessions().totals; }

// ---- models ---------------------------------------------------------------
function parseRoles() {
  const out = {};
  try {
    const t = fs.readFileSync(CONFIG_YML, "utf8");
    const block = /modelRoles:[^\n]*\n([\s\S]*?)(?:\n\S|$)/.exec(t);
    if (block) for (const m of block[1].matchAll(/^[ \t]+([\w-]+):[ \t]*(.+)$/gm)) out[m[1]] = m[2].trim();
  } catch {}
  return out;
}
function listModels() {
  const providers = [];
  for (const r of q(modelsDb, "SELECT provider_id, version, updated_at, authoritative, models FROM model_cache ORDER BY provider_id")) {
    let models = []; try { models = JSON.parse(r.models); } catch {}
    providers.push({
      provider: r.provider_id, version: r.version, updatedAt: r.updated_at ? Math.round(r.updated_at / 1000) : null, authoritative: !!r.authoritative,
      models: models.map((m) => ({ id: m.id, name: m.name || m.id, api: m.api || null, reasoning: !!m.reasoning, contextWindow: m.contextWindow ?? null, maxTokens: m.maxTokens ?? null })),
    });
  }
  let modelsYml = ""; try { modelsYml = fs.readFileSync(MODELS_YML, "utf8"); } catch {}
  return { roles: parseRoles(), providers, modelsYml };
}

// ---- cache / config / overview --------------------------------------------
function listCache() {
  const now = Date.now();
  return q(agentDb, "SELECT key, length(value) size, expires_at FROM cache ORDER BY key").map((r) => ({
    key: r.key, size: r.size, expiresAt: r.expires_at ? r.expires_at * 1000 : null,
    expired: r.expires_at ? r.expires_at * 1000 < now : false,
    kind: r.key.startsWith("usage_cache:") ? "usage" : "other",
  }));
}
function deleteCache(key) { backup(); agentDb.prepare("DELETE FROM cache WHERE key=?").run(key); }
function clearCache(scope) { backup(); if (scope === "usage") agentDb.prepare("DELETE FROM cache WHERE key LIKE 'usage_cache:%'").run(); else agentDb.prepare("DELETE FROM cache").run(); }
function readConfig() {
  const read = (p) => { try { return fs.readFileSync(p, "utf8"); } catch { return null; } };
  return {
    configYml: read(CONFIG_YML), modelsYml: read(MODELS_YML),
    settings: q(agentDb, "SELECT key, value, updated_at updatedAt FROM settings ORDER BY key"),
    schema: { agent: q1(agentDb, "SELECT version FROM schema_version LIMIT 1")?.version ?? null, auth: q1(agentDb, "SELECT version FROM auth_schema_version LIMIT 1")?.version ?? null },
    paths: { agentDb: AGENT_DB, historyDb: HISTORY_DB, modelsDb: MODELS_DB, configYml: CONFIG_YML, modelsYml: MODELS_YML, dataDir: DATA_DIR },
  };
}
function ompPids() {
  const run = (cmd) => execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  try {
    if (process.platform === "win32") return [...run('tasklist /FI "IMAGENAME eq omp.exe" /NH /FO CSV').matchAll(/^"omp\.exe","(\d+)"/gim)].map((m) => m[1]);
    const o = run("pgrep -x omp || true").trim();
    return o ? o.split(/\s+/) : [];
  } catch { return []; }
}
function overview() {
  const accounts = listAccounts();
  const active = accounts.filter((a) => !a.disabled).length;
  const provs = [...new Set(accounts.map((a) => a.provider))];
  const scan = scanSessions();
  const since7ms = Date.now() - 7 * 86400000;
  const recentPrompts = scan.prompts.slice(-12).reverse().map((p, i) => ({ id: i, prompt: p.text, cwd: p.slug, sessionId: p.sessionId, createdAt: p.ts ? Math.floor(p.ts / 1000) : null }));
  const modelCount = q(modelsDb, "SELECT models FROM model_cache").reduce((n, r) => { try { return n + JSON.parse(r.models).length; } catch { return n; } }, 0);
  return {
    version: VERSION, generatedAt: Date.now(), ompPids: ompPids(),
    paths: { agentDb: AGENT_DB, dataDir: DATA_DIR }, backupDir: BACKUP_DIR,
    has: { history: !!historyDb, models: !!modelsDb },
    accounts: { total: accounts.length, active, disabled: accounts.length - active, byProvider: provs.map((p) => ({ provider: p, count: accounts.filter((a) => a.provider === p).length })), list: accounts },
    sessions: { total: scan.totals.sessions, prompts: scan.prompts.length, last7d: scan.prompts.filter((p) => p.ts && p.ts >= since7ms).length, recent: recentPrompts },
    models: { providers: q(modelsDb, "SELECT provider_id FROM model_cache").length, total: modelCount },
    roles: parseRoles(),
  };
}

// ---- http -----------------------------------------------------------------
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".json": "application/json", ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff" };
function send(res, code, obj) { const b = JSON.stringify(obj); res.writeHead(code, { "content-type": "application/json; charset=utf-8" }); res.end(b); }
function readBody(req) { return new Promise((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { try { r(b ? JSON.parse(b) : {}); } catch { r({}); } }); }); }
function serveStatic(res, urlPath) {
  let rel = urlPath === "/" ? "/index.html" : urlPath;
  const fp = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!fp.startsWith(PUBLIC_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end("not found"); return; }
  res.writeHead(200, { "content-type": MIME[path.extname(fp)] || "application/octet-stream", "cache-control": "no-cache" });
  res.end(fs.readFileSync(fp));
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://${HOST}:${PORT}`);
  const p = u.pathname;
  try {
    if (req.method === "GET" && !p.startsWith("/api/")) return serveStatic(res, p);

    if (req.method === "GET") {
      if (p === "/api/overview") return send(res, 200, overview());
      if (p === "/api/accounts") return send(res, 200, { accounts: listAccounts() });
      if (p === "/api/sessions") return send(res, 200, listSessions({ limit: +u.searchParams.get("limit") || 60, offset: +u.searchParams.get("offset") || 0, q: u.searchParams.get("q") || "" }));
      if (p.startsWith("/api/sessions/")) { const d = sessionDetail(decodeURIComponent(p.slice("/api/sessions/".length))); return d ? send(res, 200, d) : send(res, 404, { error: "session not found" }); }
      if (p === "/api/search") return send(res, 200, searchHistory(u.searchParams.get("q") || ""));
      if (p === "/api/models") return send(res, 200, listModels());
      if (p === "/api/usage") return send(res, 200, { accounts: listAccounts(), modelUsage: q(agentDb, "SELECT model_key modelKey, last_used_at lastUsedAt FROM model_usage ORDER BY last_used_at DESC"), activity: activityByDay(14) });
      if (p === "/api/cost") return send(res, 200, costReport());
      if (p === "/api/cache") return send(res, 200, { entries: listCache() });
      if (p === "/api/config") return send(res, 200, readConfig());
      if (p === "/api/backups") return send(res, 200, { backups: listBackups(), backupDir: BACKUP_DIR });
    }

    if (req.method === "POST") {
      const body = await readBody(req);
      const id = Number(body.id);
      if (p === "/api/account/disable") { disableAcc(id); return send(res, 200, { ok: true, accounts: listAccounts() }); }
      if (p === "/api/account/enable") { enableAcc(id); return send(res, 200, { ok: true, accounts: listAccounts() }); }
      if (p === "/api/account/delete") { removeAcc(id); return send(res, 200, { ok: true, accounts: listAccounts() }); }
      if (p === "/api/account/keep-only") { keepOnly(String(body.provider || ""), id); return send(res, 200, { ok: true, accounts: listAccounts() }); }
      if (p === "/api/account/reveal") return send(res, 200, reveal(id));
      if (p === "/api/cache/delete") { deleteCache(String(body.key || "")); return send(res, 200, { ok: true, entries: listCache() }); }
      if (p === "/api/cache/clear") { clearCache(String(body.scope || "usage")); return send(res, 200, { ok: true, entries: listCache() }); }
      if (p === "/api/backup") return send(res, 200, { ok: true, path: backup(), backups: listBackups() });
    }
    send(res, 404, { error: "not found" });
  } catch (e) { send(res, 500, { error: String((e && e.message) || e) }); }
});

if (!hasFlag("--no-backup")) { try { backup(); } catch (e) { console.error("startup backup failed:", e.message); } }

server.on("error", (e) => {
  if (e.code === "EADDRINUSE") console.error(`port ${PORT} is in use. Try: node server.mjs --port ${PORT + 1}`);
  else console.error("server error:", e.message);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${server.address().port}`;
  console.log(`\n  omp-lb v${VERSION}  ${url}`);
  console.log(`  agent.db: ${AGENT_DB}`);
  console.log(`  history: ${historyDb ? "ok" : "missing"} · models: ${modelsDb ? "ok" : "missing"}\n`);
  if (hasFlag("--open")) { const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "start" : "xdg-open"; try { spawn(cmd, [url], { stdio: "ignore", detached: true, shell: process.platform === "win32" }).unref(); } catch {} }
});
