// webhook-foody: recebe os avisos do Foody Delivery (entrega aceita, coletada, entregue, cancelada)
// e alimenta o módulo Entregas com quem entregou cada pedido.
//
// Publicar com verify_jwt DESLIGADO (quem chama é o Foody, sem login do Supabase):
//   supabase functions deploy webhook-foody --no-verify-jwt
//
// Segurança:
// - Falha FECHADA: sem o segredo FOODY_WEBHOOK_TOKEN (16+ caracteres) e sem o hash do token no banco
//   (seguranca.foody_token, lido por fn_foody_token_hash, só service_role), recusa tudo.
// - O token pode vir em Authorization: Bearer, em x-webhook-token / x-foody-token / x-api-key / token,
//   em ?token= na URL, ou como assinatura X-App-Signature (HMAC-SHA256 do corpo, padrão Open Delivery).
//   Comparação em tempo constante.
// - 20 erros de token por IP a cada 15 min bloqueiam o IP; no máximo 600 avisos por IP a cada 10 min.
// - Corpo limitado a 256 KB. Dados pessoais do cliente são removidos antes de gravar.
// - Resposta sem detalhes internos.
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { consumirLimite, erroInterno, falha, iguaisSeguro, ipDe, limiteLivre, registrarTentativa, resposta, servico } from "../_shared/seguranca.ts";
import { casarEntregador, chaveEvento, type Colab, extrairEvento, type EventoFoody, mascararPayload, separarEventos, tokenDoCorpo, tokensRecebidos, type Vinculo } from "./regras.ts";

const MAX = 256_000;

async function sha256Hex(texto: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmacHex(segredo: string, texto: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(texto));
  return [...new Uint8Array(s)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Modo sem segredo no painel: o banco guarda só o SHA-256 do token (fn_foody_token_hash). */
async function autorizadoPorHash(req: Request, url: URL, hash: string, extra: string[] = []): Promise<boolean> {
  let ok = false;
  for (const t of [...tokensRecebidos(req.headers, url), ...extra]) if (t.length >= 16 && await iguaisSeguro(await sha256Hex(t), hash)) ok = true;
  return ok;
}

async function autorizado(req: Request, url: URL, corpo: string, segredo: string, extra: string[] = []): Promise<boolean> {
  let ok = false;
  // Compara todos (sem sair no primeiro) para não vazar tempo.
  for (const t of [...tokensRecebidos(req.headers, url), ...extra]) if (await iguaisSeguro(t, segredo)) ok = true;
  const assinatura = (req.headers.get("x-app-signature") ?? req.headers.get("x-signature") ?? "").replace(/^sha256=/i, "").trim().toLowerCase();
  if (assinatura) {
    if (await iguaisSeguro(assinatura, await hmacHex(segredo, corpo))) ok = true;
  }
  return ok;
}

Deno.serve(async (req: Request) => {
  // Teste de conexão feito pelo painel do Foody ao criar o gatilho: responde OK sem processar nada.
  if (req.method === "GET" || req.method === "HEAD") return resposta(req, { ok: true, servico: "webhook-foody" }, 200);
  if (req.method !== "POST") return resposta(req, falha("Use POST."), 405);
  const ip = ipDe(req);
  try {
    const segredo = Deno.env.get("FOODY_WEBHOOK_TOKEN") ?? "";
    let hashBanco = "";
    if (segredo.length < 16) {
      const { data } = await servico().rpc("fn_foody_token_hash");
      hashBanco = typeof data === "string" && /^[0-9a-f]{64}$/.test(data) ? data : "";
      if (!hashBanco) return resposta(req, falha("Webhook não configurado."), 503);
    }
    const chaveIp = `webhook_foody:${ip}`;
    if (!(await limiteLivre(chaveIp, 20, 900))) return resposta(req, falha("Muitas tentativas."), 429);

    if (Number(req.headers.get("content-length") ?? "0") > MAX) return resposta(req, falha("Conteúdo grande demais."), 413);
    const bruto = await req.text().catch(() => "");
    if (bruto.length > MAX) return resposta(req, falha("Conteúdo grande demais."), 413);

    const url = new URL(req.url);
    // O Foody manda o token DENTRO do corpo: { uid, updateDate, event, token, status }.
    const doCorpo = tokenDoCorpo(bruto);
    const ok = segredo.length >= 16 ? await autorizado(req, url, bruto, segredo, doCorpo) : await autorizadoPorHash(req, url, hashBanco, doCorpo);
    if (!ok) {
      await registrarTentativa(chaveIp);
      // Diagnóstico sem expor valores: só os NOMES dos cabeçalhos e o tamanho/campos do corpo.
      let campos: string[] = [];
      try { const j = bruto ? JSON.parse(bruto) : {}; campos = j && typeof j === "object" ? Object.keys(j).slice(0, 20) : []; } catch { /* corpo não-JSON */ }
      console.log("foody sem token valido:", JSON.stringify({ headers: [...req.headers.keys()].filter((h) => !/^(cf-|x-forwarded|x-real-ip|sb-|baggage|traceparent)/.test(h)), bytes: bruto.length, campos }));
      // O painel do Foody testa a URL ao salvar o gatilho e recusa qualquer resposta ≠ 200.
      // Sem token válido NADA é processado nem gravado; só respondemos 200 (o limite por IP continua valendo).
      return resposta(req, { ok: true, ignorado: true }, 200);
    }
    if (!(await consumirLimite(`webhook_foody_ok:${ip}`, 600, 600))) return resposta(req, falha("Muitos avisos. Aguarde."), 429);

    let corpo: unknown = {};
    try { corpo = bruto ? JSON.parse(bruto) : {}; } catch { corpo = {}; }
    const eventos = separarEventos(corpo);
    if (!eventos.length) return resposta(req, { ok: true, recebidos: 0 });

    const sb = servico();
    const ctx = await contexto(sb);
    const tipoUrl = url.searchParams.get("event") ?? url.searchParams.get("tipo");
    const hash = await sha256Hex(bruto);
    const resultados: string[] = [];
    for (const [i, payload] of eventos.entries()) {
      resultados.push(await processar(sb, ctx, payload, tipoUrl, eventos.length > 1 ? `${hash}:${i}` : hash));
    }
    return resposta(req, { ok: true, recebidos: eventos.length, resultados });
  } catch (e) {
    return erroInterno(req, e);
  }
});

type Ctx = { vinculos: Vinculo[]; colabs: Colab[] };

async function contexto(sb: SupabaseClient): Promise<Ctx> {
  const [v, c] = await Promise.all([
    sb.from("foody_entregadores").select("nome_foody, entregador_id_foody, colaborador_id").limit(500),
    sb.from("colaboradores").select("id, nome, vinculo, funcao, ativo").eq("ativo", true).limit(500),
  ]);
  if (v.error) console.error("vinculos:", v.error.message);
  if (c.error) console.error("colaboradores:", c.error.message);
  return {
    vinculos: (v.data ?? []).map((x) => ({ nomeFoody: x.nome_foody, entregadorIdFoody: x.entregador_id_foody, colaboradorId: x.colaborador_id })),
    colabs: (c.data ?? [])
      .filter((x) => x.vinculo === "motoboy" || /motoboy|entreg/i.test(x.funcao ?? ""))
      .map((x) => ({ id: x.id, nome: x.nome })),
  };
}

/** Casa o aviso com um pedido nosso (id do Anota Aí). Devolve o pedido_ref e o canal. */
async function acharPedido(sb: SupabaseClient, e: EventoFoody, recebido: string): Promise<{ ref: string; canal: string | null } | null> {
  const canalDe = (p: unknown) => {
    const s = String((p as Record<string, unknown> | null)?.salesChannel ?? "").toLowerCase();
    return s.includes("ifood") ? "ifood" : s ? "anotaai" : null;
  };
  if (e.refsCandidatas.length) {
    const { data, error } = await sb.from("anotaai_eventos").select("pedido_ref, payload->salesChannel")
      .in("pedido_ref", e.refsCandidatas).order("recebido_em", { ascending: false }).limit(1);
    if (error) console.error("pedido por id:", error.message);
    const r = data?.[0] as { pedido_ref: string; salesChannel?: string } | undefined;
    if (r) return { ref: r.pedido_ref, canal: canalDe(r) };
  }
  // Número curto (shortReference do Anota Aí) se repete com o tempo: só vale no mesmo período.
  if (e.pedidoDisplay && /^\d{1,6}$/.test(e.pedidoDisplay)) {
    const t = new Date(e.eventoEm ?? recebido).getTime();
    const { data, error } = await sb.from("anotaai_eventos").select("pedido_ref, payload->salesChannel")
      .eq("payload->>shortReference", e.pedidoDisplay)
      .gte("recebido_em", new Date(t - 14 * 3600_000).toISOString())
      .lte("recebido_em", new Date(t + 2 * 3600_000).toISOString())
      .not("pedido_ref", "is", null)
      .order("recebido_em", { ascending: false }).limit(1);
    if (error) console.error("pedido por número:", error.message);
    const r = data?.[0] as { pedido_ref: string; salesChannel?: string } | undefined;
    if (r) return { ref: r.pedido_ref, canal: canalDe(r) };
  }
  return null;
}

async function processar(sb: SupabaseClient, ctx: Ctx, payload: unknown, tipoUrl: string | null, hash: string): Promise<string> {
  const e = extrairEvento(payload, tipoUrl);
  const recebido = new Date().toISOString();
  const pedido = await acharPedido(sb, e, recebido);
  const casou = casarEntregador(e.entregadorNome, e.entregadorId, ctx.vinculos, ctx.colabs);

  const ins = await sb.from("foody_eventos").upsert({
    chave: chaveEvento(e, hash),
    tipo_evento: e.tipo,
    status: e.status,
    evento_em: e.eventoEm,
    pedido_externo: e.pedidoExterno ?? e.entregaId,
    pedido_display: e.pedidoDisplay,
    entrega_externa: e.entregaId,
    numero_pedido: pedido?.ref ?? null,
    canal: pedido?.canal ?? e.canal ?? null,
    entregador_id_foody: e.entregadorId,
    entregador_nome: e.entregadorNome,
    distancia_km: e.distanciaKm,
    taxa_entrega: e.taxaEntrega,
    valor_logistica: e.valorLogistica,
    bairro: e.bairro,
    cidade: e.cidade,
    payload: mascararPayload(payload) ?? {},
  }, { onConflict: "chave", ignoreDuplicates: true }).select("id");
  if (ins.error) { console.error("foody_eventos:", ins.error.message); return "erro_gravar"; }
  const id = ins.data?.[0]?.id as string | undefined;
  if (!id) return "repetido";

  const ap = await sb.rpc("fn_foody_aplicar", { p_evento: id, p_colaborador: casou?.colaboradorId ?? null });
  if (ap.error) {
    console.error("fn_foody_aplicar:", ap.error.message);
    await sb.from("foody_eventos").update({ resultado: "erro_aplicar", processado_em: recebido }).eq("id", id);
    return "erro_aplicar";
  }
  return String(ap.data ?? "ok");
}
