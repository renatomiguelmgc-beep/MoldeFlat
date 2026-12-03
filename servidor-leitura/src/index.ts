/**
 * MoldeFlat — servidor de leitura (Cloudflare Worker).
 *
 * O app manda um recorte (foto em alta resolução, já sem perspectiva) de cada peça do molde de papel,
 * com os furos marcados F1, F2… e as linhas de dobra marcadas D1, D2…; aqui o Claude lê o que está
 * escrito à mão: a etiqueta padrão da AllSets, o ângulo de cada dobra e a medida de cada furo.
 *
 * Só atende quem está logado no app (confere o token do Firebase) e só os sites de ALLOWED_ORIGINS.
 * A chave da Anthropic fica como segredo do Worker (wrangler secret put ANTHROPIC_API_KEY).
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

interface Env {
  ANTHROPIC_API_KEY: string;
  FIREBASE_API_KEY: string;
  ALLOWED_ORIGINS: string;
}

const MODEL = "claude-opus-5-5";
const MAX_RECORTES = 40;
const MAX_BODY_BYTES = 24 * 1024 * 1024; // a API aceita até 32 MB por pedido

// ---------- o que o app manda ----------
const Pedido = z.object({
  catalogo: z.array(z.object({ nome: z.string(), cod: z.string() })).max(400).default([]),
  recortes: z
    .array(
      z.object({
        n: z.number().int(),
        imagem: z.string().min(100), // JPEG em base64 (sem o prefixo data:)
        furos: z.array(z.string()).max(60).default([]),
        dobras: z.array(z.string()).max(60).default([]),
        larguraMm: z.number().optional(),
        alturaMm: z.number().optional(),
      }),
    )
    .min(1)
    .max(MAX_RECORTES),
});

// ---------- o que o Claude devolve (saída estruturada) ----------
const Leitura = z.object({
  pecas: z.array(
    z.object({
      n: z.number().int().describe("número da peça, igual ao do recorte"),
      etiqueta: z.object({
        presente: z.boolean().describe("true se a etiqueta padrão AllSets aparece neste recorte"),
        fabricante: z.string(),
        ano: z.string(),
        modelo: z.string(),
        peca: z.string().describe("o que está escrito no campo PEÇA, como escrito"),
        peca_lista: z.string().describe("o nome EXATO do catálogo que corresponde à peça, ou vazio se não houver"),
        codigo: z.string(),
        qtd: z.string(),
        espessura_mm: z.string().describe("só o número, com ponto decimal (ex.: 2.5)"),
        lado: z.enum(["L", "R", ""]).describe("L = ESQUERDO marcado, R = DIREITO marcado, vazio = nenhum"),
        vidro: z.string(),
        data: z.string(),
      }),
      dobras: z.array(
        z.object({
          id: z.string().describe("D1, D2… como marcado no recorte"),
          angulo: z.string().describe("ângulo escrito junto da linha, com sinal: +135, -135, +90… vazio se não houver"),
        }),
      ),
      furos: z.array(
        z.object({
          id: z.string().describe("F1, F2… como marcado no recorte"),
          diametro_mm: z.string().describe("medida escrita junto do furo, só o número (8, 10, 12, 18…); vazio se não houver"),
        }),
      ),
      duvidas: z.string().describe("o que ficou ilegível ou duvidoso, em poucas palavras; vazio se nada"),
    }),
  ),
});

const INSTRUCOES = `Você lê moldes de papel de peças de aço para blindagem automotiva (empresa AllSets), fotografados sobre um quadro preto.
Cada imagem é o recorte de UMA peça (já sem perspectiva). Marcações em CIANO foram desenhadas pelo app, não pelo desenhista:
- F1, F2…: furos. Leia a medida do furo escrita à mão perto dele (normalmente 8, 10, 12 ou 18 mm; pode vir como "Ø10", "10mm", "fu 10").
- D1, D2…: linhas de dobra. Leia o ângulo escrito à mão perto da linha (normalmente +135, às vezes -135 ou outro). Mantenha o sinal como escrito; se não houver sinal, use "+".
A etiqueta padrão (impressa, preenchida à caneta) tem os campos: FABRICANTE, ANO, MODELO, PEÇA, QTD, CÓDIGO, ESPESSURA (mm), LADO (caixas ESQUERDO/DIREITO), VIDRO, DATA.
Regras:
- Devolva um item em "pecas" para cada recorte, com o mesmo n, e um item para cada id F#/D# informado (vazio se não conseguir ler).
- Não invente: campo ilegível ou ausente fica vazio, e explique em "duvidas".
- Em "peca_lista", escolha o nome exato do catálogo abaixo que corresponde ao campo PEÇA ou ao CÓDIGO (os códigos do catálogo são sem o L/R final; ex.: COAL = Coluna A, lado esquerdo).
- Números com vírgula viram ponto (2,5 -> 2.5).
- Escrita à mão que não é etiqueta, ângulo ou furo (cotas, rabiscos) é ignorada.`;

function corsHeaders(origin: string | null, env: Env): Record<string, string> {
  const allowed = env.ALLOWED_ORIGINS.split(",").map((s) => s.trim());
  const ok = origin && allowed.includes(origin);
  return {
    "Access-Control-Allow-Origin": ok ? origin : allowed[0],
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(body: unknown, status: number, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...cors } });
}

// Confere o login: o Firebase só devolve o usuário se o token for válido e não expirado.
async function usuarioLogado(idToken: string, env: Env): Promise<string | null> {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${env.FIREBASE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  if (!r.ok) return null;
  const data = (await r.json()) as { users?: { email?: string; disabled?: boolean }[] };
  const u = data.users && data.users[0];
  return u && !u.disabled ? u.email || "?" : null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(request.headers.get("Origin"), env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/") return json({ ok: true, servico: "moldeflat-leitura" }, 200, cors);
    if (request.method !== "POST" || url.pathname !== "/ler") return json({ erro: "rota inválida" }, 404, cors);

    const auth = request.headers.get("Authorization") || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!token || !(await usuarioLogado(token, env))) return json({ erro: "login expirado: entre de novo no app" }, 401, cors);

    const len = Number(request.headers.get("Content-Length") || 0);
    if (len > MAX_BODY_BYTES) return json({ erro: "fotos grandes demais para um envio só" }, 413, cors);

    let pedido: z.infer<typeof Pedido>;
    try {
      pedido = Pedido.parse(await request.json());
    } catch (e) {
      return json({ erro: "pedido inválido" }, 400, cors);
    }

    const catalogo = pedido.catalogo.map((c) => `${c.nome} = ${c.cod || "(sem código)"}`).join("\n");
    const content: Anthropic.Beta.BetaContentBlockParam[] = [];
    for (const r of pedido.recortes) {
      const tam = r.larguraMm && r.alturaMm ? ` (${Math.round(r.larguraMm)} x ${Math.round(r.alturaMm)} mm)` : "";
      content.push({
        type: "text",
        text: `Peça ${r.n}${tam}. Furos marcados: ${r.furos.join(", ") || "nenhum"}. Linhas de dobra marcadas: ${r.dobras.join(", ") || "nenhuma"}.`,
      });
      content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: r.imagem } });
    }
    content.push({ type: "text", text: "Leia a etiqueta, os ângulos das dobras e as medidas dos furos de cada peça." });

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    try {
      const resp = await client.beta.messages.parse({
        model: MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "medium", format: betaZodOutputFormat(Leitura) },
        system: [
          { type: "text", text: INSTRUCOES },
          { type: "text", text: "Catálogo de peças (nome = código):\n" + catalogo, cache_control: { type: "ephemeral" } },
        ],
        messages: [{ role: "user", content }],
      });
      if (resp.stop_reason === "refusal") return json({ erro: "a leitura foi recusada para estas fotos" }, 422, cors);
      if (resp.stop_reason === "max_tokens" || !resp.parsed_output) return json({ erro: "leitura incompleta, tente com menos peças" }, 502, cors);
      return json({ leitura: resp.parsed_output, modelo: resp.model, uso: resp.usage }, 200, cors);
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError) return json({ erro: "muitas leituras ao mesmo tempo, tente em 1 minuto" }, 429, cors);
      if (e instanceof Anthropic.AuthenticationError) return json({ erro: "chave da Anthropic inválida no servidor" }, 500, cors);
      if (e instanceof Anthropic.APIError) return json({ erro: `erro da IA (${e.status})` }, 502, cors);
      return json({ erro: "falha na leitura" }, 500, cors);
    }
  },
};
