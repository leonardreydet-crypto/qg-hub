import { describe, it, expect, vi, beforeEach } from "vitest";
import worker from "../src/index";

// Fausse base D1 minimale (assez pour ce lot).
function fakeDb(rows: { source: string; derniere_reussite: string }[] = []) {
  return {
    prepare: (_sql: string) => ({
      run: async () => ({ success: true }),
      all: async () => ({ results: rows }),
    }),
  } as unknown as D1Database;
}

const TOKEN = "jeton-de-test-xxxxxxxxxxxxxxxx";
const TOPIC = "sujet-de-test-yyyyyyyyyyyy";
const env = () => ({ AUTH_TOKEN: TOKEN, NTFY_TOPIC: TOPIC, DB: fakeDb() });

const rpc = (method: string, params?: unknown, id: number | null = 1) =>
  JSON.stringify({ jsonrpc: "2.0", ...(id === null ? {} : { id }), method, params });

const post = (path: string, body: string, headers: Record<string, string> = {}) =>
  new Request("https://qg.example.workers.dev" + path, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
    body,
  });

let ntfyCalls: { url: string; body: any }[] = [];
beforeEach(() => {
  ntfyCalls = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    ntfyCalls.push({ url: String(url), body: JSON.parse(String(init.body)) });
    return new Response("{}", { status: 200 });
  });
});

describe("authentification", () => {
  it("refuse sans jeton", async () => {
    const r = await worker.fetch(post("/mcp", rpc("tools/list")), env());
    expect(r.status).toBe(401);
  });
  it("refuse avec un mauvais jeton (chemin)", async () => {
    const r = await worker.fetch(post("/mcp/mauvais", rpc("tools/list")), env());
    expect(r.status).toBe(401);
  });
  it("refuse avec un mauvais en-tête", async () => {
    const r = await worker.fetch(post("/mcp", rpc("tools/list"), { authorization: "Bearer mauvais" }), env());
    expect(r.status).toBe(401);
  });
  it("refuse tout si AUTH_TOKEN n'est pas configuré (échec fermé)", async () => {
    const r = await worker.fetch(post("/mcp/", rpc("tools/list")), { ...env(), AUTH_TOKEN: "" });
    expect(r.status).toBe(401);
    const r2 = await worker.fetch(post("/mcp", rpc("tools/list"), { authorization: "Bearer " }), { ...env(), AUTH_TOKEN: "" });
    expect(r2.status).toBe(401);
  });
  it("accepte le jeton dans le chemin ou en-tête Bearer", async () => {
    const a = await worker.fetch(post(`/mcp/${TOKEN}`, rpc("tools/list")), env());
    const b = await worker.fetch(post("/mcp", rpc("tools/list"), { authorization: `Bearer ${TOKEN}` }), env());
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
  });
});

describe("protocole MCP", () => {
  it("initialize répond avec les capacités tools", async () => {
    const r = await worker.fetch(
      post(`/mcp/${TOKEN}`, rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } })),
      env(),
    );
    const j: any = await r.json();
    expect(j.result.protocolVersion).toBe("2025-06-18");
    expect(j.result.capabilities.tools).toBeDefined();
    expect(j.result.serverInfo.name).toBe("qg-hub");
  });
  it("notification → 202 sans corps", async () => {
    const r = await worker.fetch(post(`/mcp/${TOKEN}`, rpc("notifications/initialized", undefined, null)), env());
    expect(r.status).toBe(202);
  });
  it("tools/list expose exactement etat_serveur et notifier", async () => {
    const r = await worker.fetch(post(`/mcp/${TOKEN}`, rpc("tools/list")), env());
    const j: any = await r.json();
    expect(j.result.tools.map((t: any) => t.name).sort()).toEqual(["etat_serveur", "notifier"]);
  });
});

describe("RÉCEPTION : depuis le projet QG, Claude appelle notifier → ntfy", () => {
  it("notifier envoie titre + texte à ntfy sur le sujet secret", async () => {
    const r = await worker.fetch(
      post(`/mcp/${TOKEN}`, rpc("tools/call", { name: "notifier", arguments: { titre: "Test QG", texte: "Réception OK é" } })),
      env(),
    );
    const j: any = await r.json();
    expect(j.result.isError).toBeFalsy();
    expect(ntfyCalls).toHaveLength(1);
    expect(ntfyCalls[0].url).toBe("https://ntfy.sh/");
    expect(ntfyCalls[0].body).toMatchObject({ topic: TOPIC, title: "Test QG", message: "Réception OK é" });
  });
  it("notifier ne divulgue jamais le sujet dans sa réponse", async () => {
    const r = await worker.fetch(
      post(`/mcp/${TOKEN}`, rpc("tools/call", { name: "notifier", arguments: { titre: "a", texte: "b" } })),
      env(),
    );
    expect(await r.text()).not.toContain(TOPIC);
  });
  it("notifier signale l'erreur si ntfy refuse", async () => {
    vi.stubGlobal("fetch", async () => new Response("no", { status: 500 }));
    const r = await worker.fetch(
      post(`/mcp/${TOKEN}`, rpc("tools/call", { name: "notifier", arguments: { titre: "a", texte: "b" } })),
      env(),
    );
    const j: any = await r.json();
    expect(j.result.isError).toBe(true);
  });
  it("notifier signale l'erreur si NTFY_TOPIC manque", async () => {
    const r = await worker.fetch(
      post(`/mcp/${TOKEN}`, rpc("tools/call", { name: "notifier", arguments: { titre: "a", texte: "b" } })),
      { ...env(), NTFY_TOPIC: "" },
    );
    const j: any = await r.json();
    expect(j.result.isError).toBe(true);
    expect(ntfyCalls).toHaveLength(0);
  });
  it("notifier refuse des arguments vides", async () => {
    const r = await worker.fetch(
      post(`/mcp/${TOKEN}`, rpc("tools/call", { name: "notifier", arguments: { titre: "", texte: "" } })),
      env(),
    );
    const j: any = await r.json();
    expect(j.result.isError).toBe(true);
    expect(ntfyCalls).toHaveLength(0);
  });
});

describe("etat_serveur", () => {
  it("renvoie version, heure et sources (vide)", async () => {
    const r = await worker.fetch(post(`/mcp/${TOKEN}`, rpc("tools/call", { name: "etat_serveur", arguments: {} })), env());
    const j: any = await r.json();
    const etat = JSON.parse(j.result.content[0].text);
    expect(etat.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(Number.isNaN(Date.parse(etat.heure))).toBe(false);
    expect(etat.sources).toEqual([]);
  });
  it("liste la dernière collecte réussie par source", async () => {
    const e = { ...env(), DB: fakeDb([{ source: "whoop", derniere_reussite: "2026-01-01T00:00:00Z" }]) };
    const r = await worker.fetch(post(`/mcp/${TOKEN}`, rpc("tools/call", { name: "etat_serveur", arguments: {} })), e);
    const j: any = await r.json();
    expect(JSON.parse(j.result.content[0].text).sources).toEqual([
      { source: "whoop", derniere_collecte_reussie: "2026-01-01T00:00:00Z" },
    ]);
  });
});

describe("RÉCEPTION Telegram : notifier passe par Telegram si configuré", () => {
  const TG_TOKEN = "123456:jeton-bot-de-test";
  const TG_CHAT = "987654321";
  const envTg = () => ({ ...env(), TELEGRAM_BOT_TOKEN: TG_TOKEN, TELEGRAM_CHAT_ID: TG_CHAT });

  it("envoie titre + texte au bon chat Telegram, et pas à ntfy", async () => {
    const r = await worker.fetch(
      post(`/mcp/${TOKEN}`, rpc("tools/call", { name: "notifier", arguments: { titre: "Test <QG>", texte: "Réception & OK" } })),
      envTg(),
    );
    const j: any = await r.json();
    expect(j.result.isError).toBeFalsy();
    expect(ntfyCalls).toHaveLength(1);
    expect(ntfyCalls[0].url).toBe(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`);
    expect(ntfyCalls[0].body).toMatchObject({ chat_id: TG_CHAT, parse_mode: "HTML" });
    expect(ntfyCalls[0].body.text).toBe("<b>Test &lt;QG&gt;</b>\nRéception &amp; OK");
  });
  it("ne divulgue jamais le jeton du bot ni le chat dans sa réponse", async () => {
    vi.stubGlobal("fetch", async () => { throw new Error(`échec https://api.telegram.org/bot${TG_TOKEN}/x`); });
    const r = await worker.fetch(
      post(`/mcp/${TOKEN}`, rpc("tools/call", { name: "notifier", arguments: { titre: "a", texte: "b" } })),
      envTg(),
    );
    const t = await r.text();
    expect(t).not.toContain(TG_TOKEN);
    expect(t).not.toContain(TG_CHAT);
    expect(JSON.parse(t).result.isError).toBe(true);
  });
  it("signale l'erreur si Telegram refuse", async () => {
    vi.stubGlobal("fetch", async () => new Response('{"ok":false}', { status: 403 }));
    const r = await worker.fetch(
      post(`/mcp/${TOKEN}`, rpc("tools/call", { name: "notifier", arguments: { titre: "a", texte: "b" } })),
      envTg(),
    );
    const j: any = await r.json();
    expect(j.result.isError).toBe(true);
    expect(j.result.content[0].text).toContain("Telegram");
  });
  it("si un seul des deux secrets Telegram existe, reste sur ntfy", async () => {
    await worker.fetch(
      post(`/mcp/${TOKEN}`, rpc("tools/call", { name: "notifier", arguments: { titre: "a", texte: "b" } })),
      { ...env(), TELEGRAM_BOT_TOKEN: TG_TOKEN },
    );
    expect(ntfyCalls[0].url).toBe("https://ntfy.sh/");
  });
});

describe("page de confidentialité (exigée par Whoop)", () => {
  it("est publique et en HTML", async () => {
    const r = await worker.fetch(new Request("https://x/confidentialite"), env());
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("text/html");
    expect(await r.text()).toContain("Politique de confidentialité");
  });
});
