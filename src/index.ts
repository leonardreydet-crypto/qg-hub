// QG Hub — lot 1 : serveur MCP distant (HTTP) sur Cloudflare Workers.
// Outils : etat_serveur, notifier. Aucun secret dans ce fichier.

export interface Env {
  DB: D1Database;
  AUTH_TOKEN: string; // secret (tableau de bord Cloudflare)
  NTFY_TOPIC: string; // secret (tableau de bord Cloudflare) — repli si Telegram absent
  TELEGRAM_BOT_TOKEN?: string; // secret (tableau de bord Cloudflare)
  TELEGRAM_CHAT_ID?: string; // secret (tableau de bord Cloudflare)
}

const VERSION = "0.2.0";
const SUPPORTED = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

// ---------- Authentification ----------

async function sameSecret(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const x = new Uint8Array(ha), y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// Le connecteur personnalisé de Claude n'envoie pas d'en-tête sur mesure :
// le jeton peut donc aller dans le chemin (/mcp/<jeton>) ou en « Authorization: Bearer ».
async function authorized(req: Request, env: Env, pathToken: string): Promise<boolean> {
  const expected = env.AUTH_TOKEN;
  if (!expected) return false; // échec fermé
  const h = req.headers.get("authorization") ?? "";
  const bearer = h.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : "";
  const candidates = [pathToken, bearer, req.headers.get("x-auth-token") ?? ""].filter(Boolean);
  let ok = false;
  for (const c of candidates) if (await sameSecret(c, expected)) ok = true;
  return ok;
}

// ---------- Outils ----------

const TOOLS = [
  {
    name: "etat_serveur",
    description: "Renvoie la version du serveur QG, l'heure, et pour chaque source la dernière collecte réussie.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "notifier",
    description: "Envoie une notification sur l'iPhone de Léonard (via Telegram, sinon ntfy).",
    inputSchema: {
      type: "object",
      properties: {
        titre: { type: "string", description: "Titre court de la notification" },
        texte: { type: "string", description: "Corps du message" },
      },
      required: ["titre", "texte"],
      additionalProperties: false,
    },
  },
];

const text = (t: string, isError = false) => ({ content: [{ type: "text", text: t }], ...(isError ? { isError: true } : {}) });

async function ensureSchema(db: D1Database) {
  await db
    .prepare("CREATE TABLE IF NOT EXISTS collectes (source TEXT PRIMARY KEY, derniere_reussite TEXT NOT NULL)")
    .run();
}

async function etatServeur(env: Env) {
  await ensureSchema(env.DB);
  const { results } = await env.DB.prepare("SELECT source, derniere_reussite FROM collectes ORDER BY source").all<{
    source: string;
    derniere_reussite: string;
  }>();
  return text(
    JSON.stringify({
      version: VERSION,
      heure: new Date().toISOString(),
      sources: (results ?? []).map((r) => ({ source: r.source, derniere_collecte_reussie: r.derniere_reussite })),
    }),
  );
}

const escapeHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function viaTelegram(env: Env, titre: string, texte: string) {
  try {
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: env.TELEGRAM_CHAT_ID,
        parse_mode: "HTML",
        text: `<b>${escapeHtml(titre)}</b>\n${escapeHtml(texte)}`,
      }),
    });
    if (!r.ok) return text(`Erreur : Telegram a répondu ${r.status}.`, true);
    return text("Notification envoyée (Telegram).");
  } catch {
    return text("Erreur : impossible de joindre Telegram.", true);
  }
}

async function viaNtfy(env: Env, titre: string, texte: string) {
  if (!env.NTFY_TOPIC) return text("Erreur : aucun canal configuré (ni Telegram ni NTFY_TOPIC).", true);
  try {
    // Publication JSON : gère proprement les accents, et garde le sujet hors de l'URL.
    const r = await fetch("https://ntfy.sh/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ topic: env.NTFY_TOPIC, title: titre, message: texte }),
    });
    if (!r.ok) return text(`Erreur : ntfy a répondu ${r.status}.`, true);
    return text("Notification envoyée.");
  } catch {
    return text("Erreur : impossible de joindre ntfy.", true);
  }
}

async function notifier(env: Env, args: any) {
  const titre = typeof args?.titre === "string" ? args.titre.trim().slice(0, 250) : "";
  const texte = typeof args?.texte === "string" ? args.texte.trim().slice(0, 3500) : "";
  if (!titre || !texte) return text("Erreur : « titre » et « texte » sont obligatoires et non vides.", true);
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) return viaTelegram(env, titre, texte);
  return viaNtfy(env, titre, texte);
}

const PRIVACY_HTML = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QG Hub – Politique de confidentialité</title></head>
<body style="font-family:system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem;line-height:1.5">
<h1>Politique de confidentialité – QG Hub</h1>
<p>QG Hub est un outil personnel et privé, utilisé par une seule personne : son propriétaire. Il n'a pas d'autres utilisateurs.</p>
<h2>Données collectées</h2>
<p>Avec l'autorisation explicite du propriétaire, QG Hub lit ses propres données WHOOP (récupération, sommeil, cycles, profil) via l'API officielle WHOOP.</p>
<h2>Utilisation</h2>
<p>Ces données servent uniquement à l'usage personnel du propriétaire (résumés et rappels). Elles ne sont ni vendues, ni partagées, ni utilisées à des fins publicitaires.</p>
<h2>Stockage</h2>
<p>Les données sont stockées dans une base de données privée hébergée par Cloudflare, accessible uniquement au propriétaire.</p>
<h2>Révocation et suppression</h2>
<p>L'accès peut être révoqué à tout moment depuis le compte WHOOP. Les données stockées peuvent être supprimées sur simple décision du propriétaire.</p>
</body></html>`;

// ---------- JSON-RPC / MCP ----------

type Rpc = { jsonrpc: "2.0"; id?: number | string | null; method: string; params?: any };

async function handle(msg: Rpc, env: Env): Promise<object | null> {
  const isNotification = msg.id === undefined || msg.id === null;
  const reply = (result: unknown) => ({ jsonrpc: "2.0", id: msg.id, result });
  const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id: msg.id ?? null, error: { code, message } });

  switch (msg.method) {
    case "initialize": {
      const asked = msg.params?.protocolVersion;
      return reply({
        protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[1],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "qg-hub", version: VERSION },
      });
    }
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: TOOLS });
    case "tools/call": {
      const name = msg.params?.name;
      try {
        if (name === "etat_serveur") return reply(await etatServeur(env));
        if (name === "notifier") return reply(await notifier(env, msg.params?.arguments));
      } catch {
        return reply(text("Erreur interne du serveur.", true));
      }
      return fail(-32602, `Outil inconnu : ${String(name)}`);
    }
    default:
      if (isNotification) return null; // ex. notifications/initialized
      return fail(-32601, `Méthode inconnue : ${msg.method}`);
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/confidentialite") {
      return new Response(PRIVACY_HTML, { headers: { "content-type": "text/html; charset=utf-8" } });
    }
    const m = url.pathname.match(/^\/mcp(?:\/([^/]*))?\/?$/);
    if (!m) return new Response("Not found", { status: 404 });

    if (!(await authorized(req, env, m[1] ?? ""))) {
      return new Response("Unauthorized", { status: 401, headers: { "www-authenticate": 'Bearer realm="qg-hub"' } });
    }
    if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON invalide" } }, { status: 400 });
    }
    const batch = Array.isArray(body);
    const msgs = (batch ? body : [body]) as Rpc[];
    const out: object[] = [];
    for (const msg of msgs) {
      if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
        out.push({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Requête invalide" } });
        continue;
      }
      const r = await handle(msg, env);
      if (r) out.push(r);
    }
    if (out.length === 0) return new Response(null, { status: 202 });
    return Response.json(batch ? out : out[0]);
  },
};
