// sync-anotaai: puxa pedidos da Anota AI e lança pedidos + baixa de estoque.
// Segurança: exige login autorizado e não operador; 20 execuções/hora por usuário
// (antes qualquer pessoa podia disparar, gastando a API e gravando pedidos).
// Segredo: ANOTAAI_TOKEN (opcional ANOTAAI_ENDPOINT).
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { consumirLimite, erroInterno, exigirUsuario, falha, preflight, resposta, servico } from "../_shared/seguranca.ts";

// deno-lint-ignore no-explicit-any
type Any = any;
const num = (v: Any) => { const n = Number(v); return isNaN(n) ? 0 : n; };

Deno.serve(async (req: Request) => {
  const pre = preflight(req);
  if (pre) return pre;
  try {
    const s = await exigirUsuario(req, { bloquearOperador: true });
    if (s instanceof Response) return s;
    if (!(await consumirLimite(`sync_anotaai:${s.user.id}`, 20, 3600))) return resposta(req, falha("Muitas sincronizações seguidas. Aguarde."), 429);

    const token = Deno.env.get("ANOTAAI_TOKEN") || Deno.env.get("ANOTAAI_WEBHOOK_SECRET");
    if (!token) return resposta(req, falha("Integração Anota AI não configurada no servidor."), 503);
    const sb = servico();
    const endpoint = Deno.env.get("ANOTAAI_ENDPOINT") || "https://api.anota.ai/v1/webhook/pedidos";

    let status = 0, bodyText = "";
    try {
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Authorization": "Bearer " + token, "content-type": "application/json", "accept": "application/json" },
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(30_000),
      });
      status = resp.status;
      bodyText = await resp.text();
    } catch (e) {
      console.error("anotaai:", String(e));
      return resposta(req, falha("Falha ao chamar a Anota AI."), 502);
    }

    let parsed: Any = null; try { parsed = JSON.parse(bodyText); } catch (_) { /* texto */ }
    await sb.from("anotaai_eventos").insert({ tipo: "sync_pull", pedido_ref: null, payload: { status, body: parsed != null ? parsed : bodyText.slice(0, 6000) } });

    const result: Any = { status };
    try {
      const orders = extractOrders(parsed).slice(0, 500);
      let pedidos = 0, baixas = 0;
      for (const o of orders) { const r = await processarPedido(sb, o, String(o?.id || o?._id || o?.orderId || "") || null); pedidos++; baixas += (r?.baixas_estoque || 0); }
      result.pedidos = pedidos; result.baixas = baixas;
    } catch (e) { console.error(e); result.erro = "Falha ao processar alguns pedidos."; }

    return resposta(req, { ok: true, status, result });
  } catch (e) {
    return erroInterno(req, e);
  }
});

function extractOrders(p: Any): Any[] {
  if (!p) return [];
  if (Array.isArray(p)) return p;
  const r = p.pedidos || p.orders || p.data || p.results || p.items || [];
  return Array.isArray(r) ? r : [];
}

async function processarPedido(sb: SupabaseClient, order: Any, ref: string | null) {
  if (ref) {
    const { data: prev } = await sb.from("pedidos").select("id").eq("numero_pedido", ref).limit(1);
    if (prev && prev.length) return { aviso: "pedido ja lancado" };
  }
  let items = order?.itens || order?.items || order?.products || order?.produtos || order?.cart || [];
  if (!Array.isArray(items)) items = [];
  if (!items.length) return { aviso: "sem itens reconhecidos" };
  const norm = items.slice(0, 200).map((it: Any) => ({
    nome: (it?.nome || it?.name || it?.produto || it?.product || it?.title || it?.descricao || "").toString().trim().slice(0, 200),
    extId: String(it?.id || it?._id || it?.productId || it?.codigo || it?.code || ""),
    qtd: num(it?.quantidade ?? it?.qtd ?? it?.quantity ?? it?.qty ?? 1) || 1,
    preco: num(it?.preco ?? it?.price ?? it?.valor ?? it?.unitPrice ?? 0),
  }));
  const total = num(order?.total ?? order?.valorTotal ?? order?.amount ?? norm.reduce((acc: number, i: Any) => acc + i.preco * i.qtd, 0));
  const { data: ped } = await sb.from("pedidos").insert({ numero_pedido: ref, canal: "anotaai", subtotal: total, total, status: "concluido", observacoes: "Importado da Anota AI" }).select().single();
  const { data: produtos } = await sb.from("produtos").select("id,nome,codigo_externo");
  const { data: insumos } = await sb.from("insumos").select("id,nome,estoque_atual,custo_unitario");
  const insById: Any = {}; (insumos || []).forEach((i: Any) => insById[i.id] = i);
  let baixas = 0; const naoMapeados: string[] = [];
  for (const it of norm) {
    const low = it.nome.toLowerCase();
    const prod = (produtos || []).find((x: Any) => it.extId && x.codigo_externo === it.extId)
      || (produtos || []).find((x: Any) => (x.nome || "").toLowerCase() === low)
      || (produtos || []).find((x: Any) => low && (x.nome || "").toLowerCase().includes(low.slice(0, 12)));
    if (ped) await sb.from("itens_pedido").insert({ pedido_id: ped.id, produto_id: prod ? prod.id : null, quantidade: Math.round(it.qtd) || 1, preco_unitario: it.preco, preco_total: it.preco * it.qtd, observacoes: prod ? null : ("Sem match: " + it.nome) });
    if (!prod) { naoMapeados.push(it.nome); continue; }
    const { data: ficha } = await sb.from("fichas_tecnicas").select("insumo_id,quantidade").eq("produto_id", prod.id);
    for (const f of (ficha || [])) {
      const insumo = insById[f.insumo_id]; if (!insumo) continue;
      const baixa = num(f.quantidade) * it.qtd;
      const saldo = num(insumo.estoque_atual) - baixa;
      await sb.from("movimentacoes_estoque").insert({ insumo_id: insumo.id, tipo: "saida_venda", quantidade: baixa, saldo_apos: saldo, custo_unit_momento: num(insumo.custo_unitario), valor_total: baixa * num(insumo.custo_unitario), referencia_tipo: "anotaai", referencia_id: ped ? ped.id : null, observacao: "Venda Anota AI " + (ref || "") });
      await sb.from("insumos").update({ estoque_atual: saldo, updated_at: new Date().toISOString() }).eq("id", insumo.id);
      insumo.estoque_atual = saldo; baixas++;
    }
  }
  return { pedido: ref, baixas_estoque: baixas, nao_mapeados: naoMapeados };
}
