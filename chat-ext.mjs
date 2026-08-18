// omp extension loaded per chat turn by server.mjs (/api/chat). Registers a single
// read-only `lb` tool that queries this omp-lb server's own GET API, then locks the
// session's active toolset down to exactly that tool. The model can therefore see
// everything omp-lb can show — and nothing else.
const ALLOW = /^(overview|accounts|usage|cost|models|cache|config|backups|search(\?[^ ]*)?|sessions(\?[^ ]*)?|sessions\/[A-Za-z0-9._-]+)$/;

export default function lbChat(pi) {
  const z = pi.zod;
  pi.setLabel("omp-lb chat");
  pi.registerTool({
    name: "lb",
    label: "omp-lb API",
    description:
      "Read-only GET query against the omp-lb dashboard API. path examples: overview | accounts | usage | cost | sessions?limit=50&q=term | sessions/<id> | search?q=term | models | cache | config | backups",
    parameters: z.object({
      path: z.string().describe("API path without the /api/ prefix, e.g. 'sessions?q=refactor' or 'sessions/abc123'"),
    }),
    loadMode: "essential",
    async execute(_id, params, signal) {
      const path = String(params.path || "").replace(/^\/?(api\/)?/, "");
      if (!ALLOW.test(path)) {
        throw new Error("path not allowed; use: overview, accounts, usage, cost, sessions[?limit=&offset=&q=], sessions/<id>, search?q=, models, cache, config, backups");
      }
      const res = await fetch(process.env.OMP_LB_URL + "/api/" + path, { method: "GET", signal });
      const text = await res.text();
      if (!res.ok) throw new Error(`GET /api/${path} -> ${res.status}: ${text.slice(0, 400)}`);
      const body = text.length > 80000 ? text.slice(0, 80000) + `\n…truncated (${text.length} bytes total; use a narrower query)` : text;
      return { content: [{ type: "text", text: body }] };
    },
  });
  pi.on("session_start", async () => {
    await pi.setActiveTools(["lb"]);
  });
}
