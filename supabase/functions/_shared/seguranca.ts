// Utilitários de segurança compartilhados pelas edge functions do GRILLATO OS.
// - CORS só para o site oficial e o ambiente local de desenvolvimento.
// - Login obrigatório: JWT validado no Auth + usuário presente em seguranca.usuarios_autorizados.
// - Limite de tentativas/uso gravado no banco (fn_limite_*), resistente a força bruta distribuída.
// - Comparação de segredos em tempo constante.
// - Erros internos vão para o log; o cliente recebe mensagem genérica.
import { createClient, type SupabaseClient, type User } from "jsr:@supabase/supabase-js@2";

const ORIGENS = new Set([
  "https://grillatohamburgueria-cell.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
]);

export function cors(req: Request, extraHeaders = ""): Record<string, string> {
  const origem = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ORIGENS.has(origem) ? origem : "https://grillatohamburgueria-cell.github.io",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" + (extraHeaders ? ", " + extraHeaders : ""),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "600",
    "Vary": "Origin",
  };
}

export function resposta(req: Request, corpo: unknown, status = 200, extraHeaders = ""): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: {
      ...cors(req, extraHeaders),
      "content-type": "application/json",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

export function preflight(req: Request, extraHeaders = ""): Response | null {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req, extraHeaders) });
  if (req.method !== "POST") return resposta(req, falha("Use POST."), 405, extraHeaders);
  return null;
}

export function ipDe(req: Request): string {
  return (req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") ||
    (req.headers.get("x-forwarded-for") ?? "").split(",")[0] || "?").trim().slice(0, 64);
}

/** Corpo de erro: `error` (padrão) e `erro` (usado pela tela do Pluggy). */
export const falha = (msg: string) => ({ error: msg, erro: msg });

let _sb: SupabaseClient | null = null;
export function servico(): SupabaseClient {
  if (!_sb) {
    _sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return _sb;
}

/** Lê o corpo JSON recusando payloads acima de maxBytes. */
export async function lerJson(req: Request, maxBytes: number): Promise<Record<string, unknown> | Response> {
  const declarado = Number(req.headers.get("content-length") ?? "0");
  if (declarado > maxBytes) return resposta(req, falha("Conteúdo grande demais."), 413);
  const texto = await req.text().catch(() => "");
  if (texto.length > maxBytes) return resposta(req, falha("Conteúdo grande demais."), 413);
  if (!texto) return {};
  try {
    const v = JSON.parse(texto);
    return v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
  } catch {
    return resposta(req, falha("JSON inválido."), 400);
  }
}

/** Consome uma cota (true = pode seguir). Em falha do banco, segue o valor de `seFalhar`. */
export async function consumirLimite(chave: string, max: number, janelaSeg: number, seFalhar = true): Promise<boolean> {
  const { data, error } = await servico().rpc("fn_limite_consumir", { p_chave: chave, p_max: max, p_janela_seg: janelaSeg });
  if (error) { console.error("limite:", error.message); return seFalhar; }
  return data === true;
}

export async function limiteLivre(chave: string, max: number, janelaSeg: number): Promise<boolean> {
  const { data, error } = await servico().rpc("fn_limite_livre", { p_chave: chave, p_max: max, p_janela_seg: janelaSeg });
  if (error) { console.error("limite:", error.message); return false; } // falha fechada
  return data === true;
}

export async function registrarTentativa(chave: string): Promise<void> {
  const { error } = await servico().rpc("fn_limite_registrar", { p_chave: chave });
  if (error) console.error("limite:", error.message);
}

export async function auditar(
  acao: string,
  opts: { alvo?: string; alvoId?: string; detalhe?: unknown; ator?: string | null; ip?: string } = {},
): Promise<void> {
  const { error } = await servico().rpc("fn_auditar", {
    p_acao: acao,
    p_alvo: opts.alvo ?? null,
    p_alvo_id: opts.alvoId ?? null,
    p_detalhe: opts.detalhe ?? null,
    p_ator: opts.ator ?? null,
    p_ip: opts.ip ?? null,
    p_origem: "edge",
  });
  if (error) console.error("auditoria:", error.message);
}

export type Sessao = { user: User; papel: string; ip: string };

/**
 * Exige usuário logado e autorizado. Devolve a sessão ou uma Response de erro.
 * - papeis: se informado, só esses papéis passam (ex.: ["admin"]).
 * - bloquearOperador: recusa papel "operador" (financeiro e dados sensíveis).
 * Falhas repetidas de token por IP são limitadas (30 a cada 10 min).
 */
export async function exigirUsuario(
  req: Request,
  opts: { bloquearOperador?: boolean; papeis?: string[] } = {},
): Promise<Sessao | Response> {
  const ip = ipDe(req);
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const chaveIp = `jwt_falho:${ip}`;
  if (!(await limiteLivre(chaveIp, 30, 600))) return resposta(req, falha("Muitas tentativas. Aguarde alguns minutos."), 429);
  if (!jwt || jwt.split(".").length !== 3) {
    await registrarTentativa(chaveIp);
    return resposta(req, falha("Faça login no GRILLATO OS."), 401);
  }
  const { data, error } = await servico().auth.getUser(jwt);
  if (error || !data?.user) {
    await registrarTentativa(chaveIp);
    return resposta(req, falha("Sessão inválida. Entre de novo."), 401);
  }
  const { data: papel, error: ep } = await servico().rpc("fn_papel_usuario", { p_user: data.user.id });
  if (ep) { console.error("papel:", ep.message); return resposta(req, falha("Não foi possível validar o acesso."), 503); }
  if (typeof papel !== "string" || !papel) {
    await auditar("ACESSO_NEGADO_NAO_AUTORIZADO", { ator: data.user.id, ip, alvo: new URL(req.url).pathname });
    return resposta(req, falha("Conta sem autorização. Peça acesso ao administrador."), 403);
  }
  if (opts.bloquearOperador && papel === "operador") return resposta(req, falha("Sem permissão para esta área."), 403);
  if (opts.papeis && !opts.papeis.includes(papel)) return resposta(req, falha("Sem permissão para esta área."), 403);
  return { user: data.user, papel, ip };
}

/** Compara dois segredos em tempo constante (HMAC com chave aleatória + XOR). */
export async function iguaisSeguro(a: string, b: string): Promise<boolean> {
  const chave = crypto.getRandomValues(new Uint8Array(32));
  const k = await crypto.subtle.importKey("raw", chave, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.sign("HMAC", k, enc.encode(a)),
    crypto.subtle.sign("HMAC", k, enc.encode(b)),
  ]);
  const x = new Uint8Array(ha), y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/** Loga o erro real e devolve mensagem genérica ao cliente. */
export function erroInterno(req: Request, e: unknown, msg = "Erro interno. Tente de novo.", status = 500): Response {
  console.error(e instanceof Error ? e.stack ?? e.message : String(e));
  return resposta(req, falha(msg), status);
}
