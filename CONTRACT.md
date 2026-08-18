# omp-lb view contract (for view modules under public/views/)

Zero-build ES modules served statically. A view module exports:
- `export async function render(param) { return "<html string>"; }`  (param = hash segment, may be null)
- `export function mount(root, param) { /* optional: wire events on `root` (the #app element) */ }`

Router does: `app.innerHTML = render(param)` then `mount(app, param)`. Navigation: `navigate(id, param)` sets `#id/param`.

## Import from ../app.js (exact names)
- `api(path, body?)` → JSON (POST if body). Throws on error.
- `fmt`: `esc(s)` (HTML-escape — ALWAYS use on user content like prompts), `rel(ms)`, `relSec(unixSec)`, `date(ms)`, `dateSec(unixSec)`, `bytes(n)`, `num(n)` (1.2K/3.4M), `pct(frac)`.
- `ui`: `page(title,sub,right?)`, `statCard({label,value,meta,icon,accent,pii})`, `badge(kind,text)` (kinds: green/amber/orange/red/sky/zinc/violet/primary/teal), `bar(frac,color?)`, `card({title,sub?,actions?,body})`, `kv([[k,vHtml,mono?],...])`, `empty(msg,icon?)`, `table({head:[],rows:[{cells:[]}],rowAttr?})`, `donut(segments,centerVal,centerSub)` (segment={label,value,color,pii?}), `providerColor(provider,i)`.
- `icons`: dashboard accounts sessions models usage system refresh eye sun moon monitor copy trash power search clock layers inbox key database check (each is an `<svg>` string).
- `store`: `store.overview` (cached `/api/overview`), `store.accounts` (array), `await store.load()`.
- `actions`: `account(act,id,provider)` (act: disable|enable|delete|keep-only|reveal), `cache(op,payload)` (op: delete{key}|clear{scope:'usage'|'all'}), `backup()`. All re-render + toast automatically.
- `navigate(id,param?)`, `rerender()`, `toast(msg)`.
- `quotaBars(quota, {compact}?)` → html bars for an account's `quota` array.
- `accountStatus(a)` → {kind,label}; `acctName(a)` → display name.
- Theme/privacy: `setTheme('light'|'dark'|'system')`, `applyTheme()`, `toggleBlur()`, `applyBlur()`.
  - A `<button data-theme-opt="light|dark|system">` gets `.active` auto-managed by applyTheme; a `<div class="toggle" data-blur-toggle>` gets `.on` auto-managed by applyBlur. Your click handler just calls setTheme/toggleBlur.

## CSS classes available (public/styles.css) — DO NOT add new CSS files; compose these
Layout: `.grid` + `.cols-2/.cols-3/.cols-4`, `.page-head`, `.sect-lbl`, `.row`, `.wrap`, `.grow`, `.split` (340px+1fr list/detail), `.list`, `.list-item` (+`.sel`,`.dim`; inner `.li1 .em`, `.li2`), `.detail-actions`.
Cards: `.card` (+`.pad`,`.hoverable`), `.card-h` (`.t`,`.s`), `.card-b`, `.stat`.
Controls: `.btn` (+`.primary`,`.warn`,`.danger`,`.sm`,`.ghost`), `.input`, `select.input`, `.search` (wrap with `${icons.search}` + `.input`), `.seg`+buttons, `.toggle`(+`.on`), `.set-row` (`.txt b/p`), `.chip`.
Data: `.badge` (+color), `.bar`>`i`, `.quota`/`.qrow`, `.kv`(`.k`/`.v`/`.v.mono`), `table.tbl` (`tr.clickable`), `.note`, `.empty`, `pre.code`, `.skeleton`.
Utility: `.mono`, `.tnum`, `.trunc`, `.clamp2`, `.pii` (blurred when privacy on), `.fade-in`, `.hidden`.

## API responses (GET)
- `/api/overview` → {version,generatedAt,ompPids:[],paths:{agentDb,dataDir},backupDir,has:{history,models},accounts:{total,active,disabled,byProvider:[{provider,count}],list:[ACCOUNT]},sessions:{total,prompts,last7d,recent:[{id,prompt,cwd,sessionId,createdAt}]},models:{providers,total},roles:{}}
- `/api/accounts` → {accounts:[ACCOUNT]}
- ACCOUNT = {id,provider,type,email,accountId,identityKey,disabled,disabledCause,hasAccess,hasRefresh,accessMasked,refreshMasked,expires(ms),expired,createdAt(sec),updatedAt(sec),quota:[LIMIT],quotaFetchedAt(ms)}
- LIMIT = {id,label,windowId,windowLabel,durationMs,resetsAt(ms),used,limit,remaining,remainingFraction,usedFraction,unit('percent'|...),status('ok'|'exhausted'|...)}
- `/api/sessions?limit=&offset=&q=` → {sessions:[{sessionId,prompts,first(sec),last(sec),cwd,firstPrompt,lastPrompt}],total}
- `/api/sessions/<sessionId>` → {sessionId,cwd,first(sec),last(sec),prompts:[{id,prompt,createdAt(sec),cwd}]}
- `/api/search?q=` → {results:[{id,prompt,cwd,sessionId,createdAt(sec)}]}
- `/api/models` → {roles:{default,slow,plan},providers:[{provider,version,updatedAt(sec),authoritative,models:[{id,name,api,reasoning,contextWindow,maxTokens}]}],modelsYml(string)}
- `/api/usage` → {accounts:[ACCOUNT],modelUsage:[{modelKey,lastUsedAt(sec)}],activity:[{day:'YYYY-MM-DD',n}]}
- `/api/cache` → {entries:[{key,size,expiresAt(ms|null),expired,kind:'usage'|'other'}]}
- `/api/config` → {configYml(string|null),modelsYml(string|null),settings:[{key,value,updatedAt(sec)}],schema:{agent,auth},paths:{agentDb,historyDb,modelsDb,configYml,modelsYml,dataDir}}
- `/api/backups` → {backups:[{name,size,mtime(ms)}],backupDir}
- `/api/chat` (POST {model,messages:[{role:'user'|'assistant',content}]}) → SSE stream of `data: {t}` events: `delta{text}`, `status{text}`, `tool{name,path,intent}`, `tool_end{ok}`, then `done{reply,usage,ms}` or `error{message}`. Spawns the omp CLI with chat-ext.mjs (read-only `lb` tool locked to the GET endpoints above). Used only by the chat widget in app.js, not by view modules.
- Sessions view param: `#sessions/<sessionId>` selects a session; `#sessions/q=<term>` prefills the prompt search instead.
- Views: dashboard, accounts, sessions, models, usage, system, chat. The chat view is a thin shell over `mountChat(root, param)` exported by app.js — full-page twin of the floating widget (shared state/stream) plus a session rail. `#chat/<id>` selects a stored conversation (localStorage `omp-lb-chats`).

## Rules
- Match the existing look. Study public/views/accounts.js and public/views/dashboard.js as the canonical pattern.
- Escape ALL user content (prompts, cwd) with fmt.esc.
- Timestamps: `created_at/updated_at/last_used_at/first/last/createdAt/updatedAt` from history/models/usage are UNIX SECONDS → use fmt.relSec/fmt.dateSec. ACCOUNT.expires/quotaFetchedAt/resetsAt and backups.mtime/cache.expiresAt are MILLISECONDS → use fmt.rel/fmt.date.
- Only create/edit your single assigned file in public/views/. Do NOT touch app.js, styles.css, server.mjs, or other views.
- Do NOT run the server, lint, format, or git. Leave verification to the integrator.
