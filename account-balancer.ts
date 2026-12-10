/**
 * account-balancer — spread sessions across a provider's OAuth accounts so
 * their quota moves together and no account runs out of its 5-hour window.
 * Works for any provider whose usage reports carry 5h/7d windows (Anthropic,
 * Codex); providers with one account or no usage reports are left to omp.
 *
 * Picks the account for every new subagent (ignoring the parent's), and for
 * main sessions at start and after an hour idle, unless `/session pin` chose
 * one. Per account of the session's provider:
 *   load     = Σ weight of sessions running on it × LOAD_PCT × smallest plan ÷ its plan,
 *              this session included (weight = model output price ÷ REFERENCE_OUTPUT_PRICE)
 *   5h       = reported 5h % used + load
 *   pace     = weekly % used − % of its week elapsed
 *   pressure = max(5h, PACE_OFFSET + pace)
 * Lowest pressure wins; ties go to the lower 5h, then the lower pace, then the
 * larger plan. Accounts that are exhausted, have under RESERVE_PCT of a weekly
 * window left, or would pass 100 − RESERVE_PCT on 5h are skipped; with none
 * left, omp picks as usual.
 *
 * The pick is an automatic pin, so omp still moves the session when its
 * account hits a limit or its reserve (auth.accountPolicies reservePct).
 * Running sessions are shared across omp processes in ../account-balancer.db.
 * Plan sizes come from ../account-balancer.json (see PLAN_SIZE).
 * Main sessions show, through the statusLine `status` segment, their running
 * subagents' accounts (`↳ dev3×2 dev2`) and the account a session starting now
 * would get (`next dev2`). Run this file with bun to see that pick per provider.
 *
 * Uses internal authStorage APIs (sessions.get/clear/pin/permits,
 * oauth.accounts, usage.reports): recheck after `omp update`.
 *
 * Survives `omp update`: lives in ~/.omp/agent/extensions (user data, not package).
 */

import { Database } from "bun:sqlite";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** The omp agent directory this extension is installed under (~/.omp/agent). */
const AGENT_DIR = join(import.meta.dir, "..");
const CONFIG_PATH = join(AGENT_DIR, "account-balancer.json");
/**
 * Plan size by provider and account email, from ../account-balancer.json:
 * `{ "planSize": { "anthropic": { "you@example.com": 10 } } }`. Accounts without
 * an entry use the plan omp reports ("Max 5x" → 5, else 1).
 */
const PLAN_SIZE: Record<string, Record<string, number>> = existsSync(CONFIG_PATH)
	? (JSON.parse(readFileSync(CONFIG_PATH, "utf8")).planSize ?? {})
	: {};
/** Remaining % kept free on every window; keep equal to auth.accountPolicies reservePct in config.yml. */
const RESERVE_PCT = 15;
/** 5h % one running reference-priced session is expected to add to the provider's smallest plan. */
const LOAD_PCT = 4;
/** Output price ($/M tokens) of Claude Sonnet and GPT Sol; a model's weight is its output price ÷ this. */
const REFERENCE_OUTPUT_PRICE = 10;
/** Weekly pace 0 (on schedule) weighs like a half-used 5h window. */
const PACE_OFFSET = 50;
/** Sessions keep their account while used within this window (omp's Anthropic warm window). */
const COLD_MS = 60 * 60 * 1000;
/** A running session that has not called the provider for this long no longer counts as load. */
const STALE_MS = 10 * 60 * 1000;
/** Rows of sessions that never shut down cleanly are dropped after this long. */
const PRUNE_MS = 24 * 60 * 60 * 1000;
const USAGE_TIMEOUT_MS = 5000;
const STATUS_POLL_MS = 2000;
/** How often the status line refetches usage reports for its next pick. */
const STATUS_REPORTS_MS = 60 * 1000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

type CredentialId = number | string;
type Limit = {
	scope: { shared?: boolean; tier?: string; modelId?: string };
	window?: { id?: string; durationMs?: number; resetsAt?: number };
	amount: { usedFraction?: number };
	status?: string;
};
type UsageReport = {
	provider: string;
	limits: Limit[];
	metadata?: { credentialId?: CredentialId; email?: string; subscriptionPlan?: string; planType?: string };
};
type Pin = { credentialId?: CredentialId; lastUsedAtMs?: number; explicit?: boolean };
type Model = { provider: string; id: string; cost?: { output?: number } };
type AuthStorage = {
	sessions: {
		get(provider: string, sessionId: string): Pin | undefined;
		clear(provider: string, sessionId: string): void;
		pin(provider: string, sessionId: string, credentialId: CredentialId, options: { restoredAtMs: number }): boolean;
		permits(provider: string, sessionId: string, credentialId: CredentialId): boolean;
	};
	oauth: { accounts(provider: string, sessionId: string): { credentialId: CredentialId; email?: string }[] };
	usage: { reports(options: { provider: string }): Promise<UsageReport[] | null | undefined> };
};
type ExtensionCtx = {
	hasUI: boolean;
	model?: Model;
	agent: { kind: "main" | "sub" };
	sessionManager: {
		getSessionId(): string;
		getSessionFile(): string | undefined;
		getHeader(): { parentSession?: string } | undefined;
		getBranch(): { type: string }[];
	};
	modelRegistry: { authStorage: AuthStorage };
	ui: { setStatus(key: string, text: string | undefined): void };
	setInterval(fn: () => void, ms: number): unknown;
};
type Candidate = {
	id: CredentialId;
	key: string;
	size: number;
	fiveHour: number;
	pace: number;
	weeklyLeft: number;
	exhausted: boolean;
};

let db: Database | undefined;

function store(): Database {
	if (db) return db;
	db = new Database(join(AGENT_DIR, "account-balancer.db"), { create: true });
	db.exec("PRAGMA journal_mode = WAL");
	db.exec("PRAGMA busy_timeout = 3000");
	db.exec(`CREATE TABLE IF NOT EXISTS live (
		session_id TEXT PRIMARY KEY,
		provider TEXT NOT NULL,
		credential_id TEXT NOT NULL,
		weight REAL NOT NULL,
		running INTEGER NOT NULL,
		updated_at INTEGER NOT NULL,
		session_file TEXT,
		parent_file TEXT
	)`);
	return db;
}

/** Weight of the sessions running on each of `provider`'s accounts, other than `sessionId`. */
function runningLoad(provider: string, sessionId: string, now: number): Map<string, number> {
	const rows = store()
		.query(
			`SELECT credential_id AS id, SUM(weight) AS weight FROM live
			WHERE provider = ? AND running = 1 AND updated_at > ? AND session_id <> ? GROUP BY credential_id`,
		)
		.all(provider, now - STALE_MS, sessionId) as { id: string; weight: number }[];
	return new Map(rows.map(row => [row.id, row.weight]));
}

function weightOf(model: Model): number {
	const price = model.cost?.output;
	return price && price > 0 ? price / REFERENCE_OUTPUT_PRICE : 1;
}

function candidate(id: CredentialId, report: UsageReport, model: Model, now: number): Candidate {
	const email = report.metadata?.email;
	const reportedPlan = /(\d+)x/i.exec(report.metadata?.subscriptionPlan ?? report.metadata?.planType ?? "")?.[1];
	const result: Candidate = {
		id,
		key: String(id),
		size: (email && PLAN_SIZE[model.provider]?.[email]) || Number(reportedPlan ?? 1),
		fiveHour: 0,
		pace: 0,
		weeklyLeft: 100,
		exhausted: false,
	};
	let pace = Number.NEGATIVE_INFINITY;
	for (const limit of report.limits) {
		// Shared windows plus the model family's own (e.g. the Fable weekly meter).
		const { shared, tier, modelId: scoped } = limit.scope;
		if (shared !== true && scoped !== model.id && !(tier !== undefined && model.id.includes(tier))) continue;
		const used = Math.min(Math.max(limit.amount.usedFraction ?? 0, 0), 1) * 100;
		if (limit.status === "exhausted" || used >= 100) result.exhausted = true;
		if (limit.window?.id === "5h") result.fiveHour = Math.max(result.fiveHour, used);
		if (limit.window?.id === "7d") {
			result.weeklyLeft = Math.min(result.weeklyLeft, 100 - used);
			const { resetsAt, durationMs = WEEK_MS } = limit.window;
			const elapsed =
				resetsAt === undefined ? 0 : Math.min(Math.max(100 * (1 - (resetsAt - now) / durationMs), 0), 100);
			pace = Math.max(pace, used - elapsed);
		}
	}
	if (pace !== Number.NEGATIVE_INFINITY) result.pace = pace;
	return result;
}

/** A candidate's projected 5h use and pressure; `skip` says why it cannot take the session. */
type Ranked = { c: Candidate; fiveHour: number; pressure: number; skip?: string };

/** Every candidate, best first: the eligible ones by pressure, then the skipped ones. */
function rank(candidates: Candidate[], load: Map<string, number>, weight: number): Ranked[] {
	const smallestPlan = Math.min(...candidates.map(c => c.size));
	const ranked = candidates.map((c): Ranked => {
		const fiveHour = c.fiveHour + (((load.get(c.key) ?? 0) + weight) * LOAD_PCT * smallestPlan) / c.size;
		let skip: string | undefined;
		if (c.exhausted) skip = "exhausted";
		else if (c.weeklyLeft < RESERVE_PCT) skip = `${Math.round(c.weeklyLeft)}% of a weekly window left`;
		else if (fiveHour >= 100 - RESERVE_PCT) skip = `5h would reach ${Math.round(fiveHour)}%`;
		return { c, fiveHour, pressure: Math.max(fiveHour, PACE_OFFSET + c.pace), skip };
	});
	return ranked.sort(
		(a, b) =>
			Number(a.skip !== undefined) - Number(b.skip !== undefined) ||
			Math.round(a.pressure) - Math.round(b.pressure) ||
			Math.round(a.fiveHour) - Math.round(b.fiveHour) ||
			a.c.pace - b.c.pace ||
			b.c.size - a.c.size,
	);
}

async function usageReports(auth: AuthStorage, provider: string): Promise<UsageReport[] | null | undefined> {
	const timeout = Promise.withResolvers<undefined>();
	const timer = setTimeout(timeout.resolve, USAGE_TIMEOUT_MS, undefined);
	try {
		// A failed or slow usage fetch leaves the choice to omp.
		return await Promise.race([auth.usage.reports({ provider }).catch(() => undefined), timeout.promise]);
	} finally {
		clearTimeout(timer);
	}
}

/** Candidates for the accounts this session may use that have a usage report. */
function candidatesOf(
	auth: AuthStorage,
	provider: string,
	sessionId: string,
	reports: UsageReport[],
	model: Model,
	now: number,
): Candidate[] {
	const result: Candidate[] = [];
	for (const { credentialId } of auth.oauth.accounts(provider, sessionId)) {
		if (!auth.sessions.permits(provider, sessionId, credentialId)) continue;
		const report = reports.find(
			r => r.provider === provider && String(r.metadata?.credentialId) === String(credentialId),
		);
		if (report) result.push(candidate(credentialId, report, model, now));
	}
	return result;
}

async function assign(ctx: ExtensionCtx, sessionId: string): Promise<void> {
	const model = ctx.model;
	if (!model) return;
	const provider = model.provider;
	const auth = ctx.modelRegistry.authStorage;
	if (auth.oauth.accounts(provider, sessionId).length < 2) return;
	const reports = await usageReports(auth, provider);
	if (!reports) return;
	const now = Date.now();
	const candidates = candidatesOf(auth, provider, sessionId, reports, model, now);
	if (candidates.length < 2) return;
	const weight = weightOf(model);
	const database = store();
	// IMMEDIATE serializes picks across processes, so a burst sees each earlier pick's load.
	database
		.transaction(() => {
			database.query("DELETE FROM live WHERE updated_at < ?").run(now - PRUNE_MS);
			const [best] = rank(candidates, runningLoad(provider, sessionId, now), weight);
			if (!best || best.skip) return;
			// Clearing first drops an inherited explicit pin; restoredAtMs records an automatic, warm pin.
			auth.sessions.clear(provider, sessionId);
			if (auth.sessions.pin(provider, sessionId, best.c.id, { restoredAtMs: now })) touch(ctx, true);
		})
		.immediate();
}

/** True unless the session holds a `/session pin` or an account it used within COLD_MS. */
function needsPick(ctx: ExtensionCtx, sessionId: string): boolean {
	if (!ctx.model) return false;
	const pin = ctx.modelRegistry.authStorage.sessions.get(ctx.model.provider, sessionId);
	if (pin?.explicit) return false;
	return Date.now() - (pin?.lastUsedAtMs ?? 0) > COLD_MS;
}

/** Records the session's current account and model weight as load, or drops it when it has no OAuth account. */
function touch(ctx: ExtensionCtx, running: boolean): void {
	const sessionId = ctx.sessionManager.getSessionId();
	const pin = ctx.model && ctx.modelRegistry.authStorage.sessions.get(ctx.model.provider, sessionId);
	if (!ctx.model || pin?.credentialId === undefined) {
		store().query("DELETE FROM live WHERE session_id = ?").run(sessionId);
		return;
	}
	store()
		.query(
			`INSERT INTO live (session_id, provider, credential_id, weight, running, updated_at, session_file, parent_file)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(session_id) DO UPDATE SET provider = excluded.provider, credential_id = excluded.credential_id,
				weight = excluded.weight, running = excluded.running, updated_at = excluded.updated_at,
				session_file = excluded.session_file, parent_file = excluded.parent_file`,
		)
		.run(
			sessionId,
			ctx.model.provider,
			String(pin.credentialId),
			weightOf(ctx.model),
			running ? 1 : 0,
			Date.now(),
			ctx.sessionManager.getSessionFile() ?? null,
			ctx.agent.kind === "sub" ? (ctx.sessionManager.getHeader()?.parentSession ?? null) : null,
		);
}

/** "↳ dev3×2 dev2" for the running subagents under this session, at any depth. */
function subagentAccounts(ctx: ExtensionCtx): string | undefined {
	const file = ctx.sessionManager.getSessionFile();
	if (!file) return undefined;
	const rows = store()
		.query(
			`WITH RECURSIVE tree(file) AS (
				SELECT ?
				UNION SELECT live.session_file FROM live JOIN tree ON live.parent_file = tree.file
				WHERE live.session_file IS NOT NULL
			)
			SELECT provider, credential_id AS id, COUNT(*) AS n FROM live
			WHERE parent_file IN (SELECT file FROM tree) AND running = 1 AND updated_at > ?
			GROUP BY provider, credential_id ORDER BY n DESC, credential_id`,
		)
		.all(file, Date.now() - STALE_MS) as { provider: string; id: string; n: number }[];
	if (rows.length === 0) return undefined;
	const auth = ctx.modelRegistry.authStorage;
	const sessionId = ctx.sessionManager.getSessionId();
	const labels = rows.map(row => {
		const email = auth.oauth.accounts(row.provider, sessionId).find(a => String(a.credentialId) === row.id)?.email;
		const name = email?.split("@")[0] ?? `#${row.id}`;
		const label = row.provider === ctx.model?.provider ? name : `${row.provider}:${name}`;
		return row.n > 1 ? `${label}×${row.n}` : label;
	});
	return `↳ ${labels.join(" ")}`;
}

/** "next dev2": the account a session starting now would get, as the bun command prints it. */
function nextAccount(ctx: ExtensionCtx, provider: string, reports: UsageReport[], now: number): string | undefined {
	const auth = ctx.modelRegistry.authStorage;
	const sessionId = ctx.sessionManager.getSessionId();
	const model: Model = { provider, id: "", cost: { output: REFERENCE_OUTPUT_PRICE } };
	const candidates = candidatesOf(auth, provider, sessionId, reports, model, now);
	if (candidates.length < 2) return undefined;
	const [best] = rank(candidates, runningLoad(provider, "", now), weightOf(model));
	if (!best || best.skip) return "next none";
	const email = auth.oauth.accounts(provider, sessionId).find(a => String(a.credentialId) === best.c.key)?.email;
	return `next ${email?.split("@")[0] ?? `#${best.c.key}`}`;
}

/** Keeps a main session's `subagents` and `next-account` statuses current. */
function showStatus(ctx: ExtensionCtx): void {
	const shown = new Map<string, string | undefined>();
	const reports = new Map<string, { at: number; list: UsageReport[] }>();
	ctx.setInterval(() => {
		const now = Date.now();
		const provider = ctx.model?.provider;
		const cached = provider === undefined ? undefined : reports.get(provider);
		if (provider !== undefined && (!cached || now - cached.at > STATUS_REPORTS_MS)) {
			reports.set(provider, { at: now, list: cached?.list ?? [] });
			void usageReports(ctx.modelRegistry.authStorage, provider).then(list => {
				if (list) reports.set(provider, { at: now, list });
			});
		}
		const statuses: [string, string | undefined][] = [
			["subagents", subagentAccounts(ctx)],
			[
				"next-account",
				provider === undefined ? undefined : nextAccount(ctx, provider, reports.get(provider)?.list ?? [], now),
			],
		];
		for (const [key, text] of statuses) {
			if (shown.get(key) === text) continue;
			shown.set(key, text);
			ctx.ui.setStatus(key, text);
		}
	}, STATUS_POLL_MS);
}

export default function accountBalancer(pi: {
	on: (event: string, handler: (event: { reason?: string }, ctx: ExtensionCtx) => unknown) => void;
}) {
	pi.on("session_start", async (_event, ctx) => {
		if (ctx.agent.kind === "main" && ctx.hasUI) showStatus(ctx);
		const sessionId = ctx.sessionManager.getSessionId();
		// A new subagent starts on its parent's account; a revived one already has history.
		const freshSubagent =
			ctx.agent.kind === "sub" && !ctx.sessionManager.getBranch().some(entry => entry.type === "message");
		if (freshSubagent || needsPick(ctx, sessionId)) await assign(ctx, sessionId);
	});
	pi.on("before_agent_start", async (event, ctx) => {
		if (event.reason === "revive") return;
		const sessionId = ctx.sessionManager.getSessionId();
		if (needsPick(ctx, sessionId)) await assign(ctx, sessionId);
	});
	pi.on("agent_start", (_event, ctx) => touch(ctx, true));
	pi.on("after_provider_response", (_event, ctx) => touch(ctx, true));
	pi.on("agent_end", (_event, ctx) => touch(ctx, false));
	pi.on("session_shutdown", (_event, ctx) => {
		store().query("DELETE FROM live WHERE session_id = ?").run(ctx.sessionManager.getSessionId());
	});
}

/**
 * `bun ~/.omp/agent/extensions/account-balancer.ts` prints, per provider, the account a session
 * starting now would get and why the others would not. omp's import never runs this.
 */
if (import.meta.main) {
	const proc = Bun.spawn(["omp", "usage", "--json", "--no-extensions"], { stdout: "pipe", stderr: "inherit" });
	const usage = (await new Response(proc.stdout).json()) as {
		reports: UsageReport[];
		accountsWithoutUsage?: { provider: string; email?: string }[];
	};
	const now = Date.now();
	console.log("A session starting now at Sonnet / GPT Sol price, on the shared windows (model meters such as Fable left out).");
	for (const provider of new Set(usage.reports.map(report => report.provider))) {
		const model: Model = { provider, id: "", cost: { output: REFERENCE_OUTPUT_PRICE } };
		const names = new Map<string, string>();
		const candidates: Candidate[] = [];
		for (const report of usage.reports) {
			const id = report.metadata?.credentialId;
			if (report.provider !== provider || id === undefined) continue;
			names.set(String(id), report.metadata?.email?.split("@")[0] ?? `#${id}`);
			candidates.push(candidate(id, report, model, now));
		}
		const load = runningLoad(provider, "", now);
		const ranked = rank(candidates, load, weightOf(model));
		const next = ranked[0] && !ranked[0].skip ? ranked[0] : undefined;
		console.log(`\n${provider} — next session: ${next ? names.get(next.c.key) : "none fits, omp picks"}`);
		for (const entry of ranked) {
			const detail = entry.skip
				? `skipped: ${entry.skip}`
				: `pressure ${Math.round(entry.pressure)} · 5h ${Math.round(entry.c.fiveHour)}% → ${Math.round(entry.fiveHour)}% · pace ${Math.round(entry.c.pace)}`;
			const running = (load.get(entry.c.key) ?? 0).toFixed(1);
			console.log(`  ${entry === next ? "→" : " "} ${(names.get(entry.c.key) ?? entry.c.key).padEnd(16)} ${detail} · running ${running}`);
		}
		for (const account of usage.accountsWithoutUsage ?? []) {
			if (account.provider !== provider) continue;
			console.log(`    ${(account.email?.split("@")[0] ?? "?").padEnd(16)} skipped: no usage report`);
		}
	}
}
