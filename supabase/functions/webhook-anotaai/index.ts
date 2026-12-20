// webhook-anotaai: recebe pedidos da Anota AI e lança pedidos/itens/clientes.
// Segurança (versão do repositório — publicar só depois de confirmar que ANOTAAI_WEBHOOK_SECRET
// está definido no Supabase e configurado na Anota AI, senão os pedidos param de entrar):
// - Falha FECHADA: sem o segredo, recusa tudo (antes aceitava qualquer um, que podia criar
//   pedidos e clientes falsos e poluir o faturamento).
// - Segredo comparado em tempo constante; 20 erros por IP a cada 15 min bloqueiam o IP.
// - Corpo limitado a 512 KB; resposta não devolve detalhes internos.
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { erroInterno, falha, iguaisSeguro, ipDe, limiteLivre, registrarTentativa, resposta, servico } from "../_shared/seguranca.ts";

// deno-lint-ignore no-explicit-any
type Any = any;
const num = (v: Any) => { const n = Number(v); return isNaN(n) ? 0 : n; };
const MAX = 512_000;

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return resposta(req, falha("Use POST."), 405);
  const ip = ipDe(req);
  try {
    const secret = Deno.env.get("ANOTAAI_WEBHOOK_SECRET") ?? "";
    if (secret.length < 16) return resposta(req, falha("Webhook não configurado."), 503);
    if (!(await limiteLivre(`webhook_anotaai:${ip}`, 20, 900))) return resposta(req, falha("Muitas tentativas."), 429);
    const url = new URL(req.url);
    const got = (url.searchParams.get("key") || req.headers.get("authorization") || req.headers.get("x-webhook-token") || "").replace(/^Bearer\s+/i, "");
    if (!(await iguaisSeguro(got, secret))) {
      await registrarTentativa(`webhook_anotaai:${ip}`);
      return resposta(req, falha("Não autorizado."), 401);
    }

    if (Number(req.headers.get("content-length") ?? "0") > MAX) return resposta(req, falha("Conteúdo grande demais."), 413);
    const raw = (await req.text()).slice(0, MAX);
    let payload: Any = {};
    try { payload = JSON.parse(raw); } catch (_) { payload = { raw: raw.slice(0, 6000) }; }

    const sb = servico();
    const tipo = payload?.type || payload?.event || payload?.tipo || url.searchParams.get("event") || null;
    const order = payload?.order || payload?.pedido || payload?.data || payload || {};
    const pedidoRef = String(order?.id || order?._id || order?.orderId || order?.codigo || order?.code || payload?.id || "").slice(0, 120) || null;

    const ins = await sb.from("anotaai_eventos").insert({ tipo, pedido_ref: pedidoRef, payload }).select().single();
    const eventoId = ins?.data?.id || null;

    let resultado: Any = {};
    try {
      resultado = await processarPedido(sb, order, pedidoRef);
      if (eventoId) await sb.from("anotaai_eventos").update({ processado: true, erro: resultado?.aviso || null }).eq("id", eventoId);
    } catch (e) {
      console.error(e);
      if (eventoId) await sb.from("anotaai_eventos").update({ processado: false, erro: String((e as Error)?.message || e).slice(0, 500) }).eq("id", eventoId);
      resultado = { erro: "falha ao processar" };
    }
    return resposta(req, { ok: true, evento: eventoId, resultado });
  } catch (e) {
    return erroInterno(req, e);
  }
});

async function upsertCliente(sb: SupabaseClient, order: Any) {
  const c = order?.customer || order?.cliente || {};
  const tel = String(c.phone || c.telefone || "").trim().slice(0, 40);
  const nome = String(c.name || c.nome || "").trim().slice(0, 200);
  const doc = String(c.taxPayerIdentificationNumber || c.documento || c.cpf || "").trim().slice(0, 30);
  if (!tel && !nome) return null;
  if (tel) {
    const { data } = await sb.from("clientes").select("id").eq("telefone", tel).limit(1);
    if (data && data.length) return data[0].id;
  }
  const { data: novo } = await sb.from("clientes").insert({ nome: nome || null, telefone: tel || null, documento: doc || null, origem: "anotaai" }).select().single();
  return novo ? novo.id : null;
}

async function processarPedido(sb: SupabaseClient, order: Any, ref: string | null) {
  if (ref) {
    const { data: prev } = await sb.from("pedidos").select("id").eq("numero_pedido", ref).limit(1);
    if (prev && prev.length) return { aviso: "pedido ja lancado (ignorado para nao duplicar)" };
  }
  let items = order?.itens || order?.items || order?.products || order?.produtos || order?.cart || [];
  if (!Array.isArray(items)) items = [];
  if (!items.length) return { aviso: "sem itens reconhecidos" };

  const norm = items.slice(0, 200).map((it: Any) => ({
    nome: (it?.nome || it?.name || it?.produto || it?.product || it?.title || it?.descricao || "").toString().trim().slice(0, 200),
    extId: String(it?.externalId || it?.internalId || it?.id || it?._id || it?.productId || it?.codigo || ""),
    qtd: num(it?.quantidade ?? it?.qtd ?? it?.quantity ?? it?.qty ?? 1) || 1,
    preco: num(it?.preco ?? it?.price ?? it?.valor ?? it?.unitPrice ?? 0),
  }));
  const total = num(order?.total ?? order?.valorTotal ?? order?.amount ?? norm.reduce((acc: number, i: Any) => acc + i.preco * i.qtd, 0));
  const canal = (order?.salesChannel || order?.type || "anotaai").toString().toLowerCase().includes("ifood") ? "ifood" : "anotaai";

  const clienteId = await upsertCliente(sb, order);
  const { data: ped } = await sb.from("pedidos").insert({ numero_pedido: ref, canal, subtotal: total, total, status: "concluido", cliente_id: clienteId, observacoes: "Importado via Anota AI" }).select().single();
  if (!ped) return { erro: "falha ao criar pedido" };

  const { data: produtos } = await sb.from("produtos").select("id,nome,codigo_externo");
  let casados = 0; const naoMapeados: string[] = [];
  for (const it of norm) {
    const low = it.nome.toLowerCase();
    const prod = (produtos || []).find((x: Any) => it.extId && x.codigo_externo && x.codigo_externo === it.extId)
      || (produtos || []).find((x: Any) => (x.nome || "").toLowerCase() === low)
      || (produtos || []).find((x: Any) => low && (x.nome || "").toLowerCase().includes(low.slice(0, 12)));
    await sb.from("itens_pedido").insert({ pedido_id: ped.id, produto_id: prod ? prod.id : null, quantidade: Math.round(it.qtd) || 1, preco_unitario: it.preco, preco_total: it.preco * it.qtd, observacoes: prod ? null : ("Sem match: " + it.nome) });
    if (prod) casados++; else naoMapeados.push(it.nome);
  }
  return { pedido: ref, itens: norm.length, casados, cliente: clienteId ? "vinculado" : "sem cliente", nao_mapeados: naoMapeados };
}
