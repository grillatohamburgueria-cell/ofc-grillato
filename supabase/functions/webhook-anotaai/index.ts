import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// webhook-anotaai: recebe pedidos da Anota AI. Mesma lógica de importação da versão em produção;
// só a autenticação mudou.
// Segurança: a chave vem em ?key= (como a Anota AI já envia), Authorization ou x-webhook-token.
// Vale o segredo ANOTAAI_WEBHOOK_SECRET; sem ele, o SHA-256 guardado no banco
// (fn_webhook_token_hash('anotaai')). Sem nenhum dos dois, recusa tudo (falha fechada).
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const num = (v: any) => { const n = Number(v); return isNaN(n) ? 0 : n; };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "content-type": "application/json" } });

async function sha256Hex(t: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function iguais(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "use POST" }, 405);
  const url = new URL(req.url);
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const got = (url.searchParams.get("key") || req.headers.get("authorization") || req.headers.get("x-webhook-token") || "").replace(/^Bearer\s+/i, "");
  const secret = Deno.env.get("ANOTAAI_WEBHOOK_SECRET") ?? "";
  let autorizado = false;
  if (secret) autorizado = iguais(got, secret);
  else {
    const { data: hash } = await sb.rpc("fn_webhook_token_hash", { p_nome: "anotaai" });
    if (typeof hash !== "string" || !/^[0-9a-f]{64}$/.test(hash)) return json({ error: "webhook nao configurado" }, 503);
    autorizado = got.length > 0 && iguais(await sha256Hex(got), hash);
  }
  if (!autorizado) return json({ error: "unauthorized" }, 401);
  if (Number(req.headers.get("content-length") ?? "0") > 512_000) return json({ error: "payload grande demais" }, 413);

  let payload: any = {};
  try { payload = await req.json(); } catch (_) { try { payload = { raw: await req.text() }; } catch (__) { payload = {}; } }

  const tipo = payload?.type || payload?.event || payload?.tipo || url.searchParams.get("event") || null;
  const order = payload?.order || payload?.pedido || payload?.data || payload || {};
  const pedidoRef = String(order?.id || order?._id || order?.orderId || order?.codigo || order?.code || payload?.id || "") || null;

  const ins = await sb.from("anotaai_eventos").insert({ tipo, pedido_ref: pedidoRef, payload }).select().single();
  const eventoId = ins?.data?.id || null;

  let resultado: any = {};
  try {
    resultado = await processarPedido(sb, order, pedidoRef);
    if (eventoId) await sb.from("anotaai_eventos").update({ processado: true, erro: resultado?.aviso || null }).eq("id", eventoId);
  } catch (e: any) {
    resultado = { erro: String(e?.message || e) };
    if (eventoId) await sb.from("anotaai_eventos").update({ processado: false, erro: resultado.erro }).eq("id", eventoId);
  }
  return json({ ok: true, evento: eventoId, resultado });
});

async function upsertCliente(sb: any, order: any) {
  const c = order?.customer || order?.cliente || {};
  const tel = String(c.phone || c.telefone || "").trim();
  const nome = String(c.name || c.nome || "").trim();
  const doc = String(c.taxPayerIdentificationNumber || c.documento || c.cpf || "").trim();
  if (!tel && !nome) return null;
  if (tel) {
    const { data } = await sb.from("clientes").select("id").eq("telefone", tel).limit(1);
    if (data && data.length) return data[0].id;
  }
  const { data: novo } = await sb.from("clientes").insert({ nome: nome || null, telefone: tel || null, documento: doc || null, origem: "anotaai" }).select().single();
  return novo ? novo.id : null;
}

async function processarPedido(sb: any, order: any, ref: string | null) {
  if (ref) {
    const { data: prev } = await sb.from("pedidos").select("id").eq("numero_pedido", ref).limit(1);
    if (prev && prev.length) return { aviso: "pedido ja lancado (ignorado para nao duplicar)" };
  }
  let items = order?.itens || order?.items || order?.products || order?.produtos || order?.cart || [];
  if (!Array.isArray(items)) items = [];
  if (!items.length) return { aviso: "sem itens reconhecidos" };

  const norm = items.map((it: any) => ({
    nome: (it?.nome || it?.name || it?.produto || it?.product || it?.title || it?.descricao || "").toString().trim(),
    extId: String(it?.externalId || it?.internalId || it?.id || it?._id || it?.productId || it?.codigo || ""),
    qtd: num(it?.quantidade ?? it?.qtd ?? it?.quantity ?? it?.qty ?? 1) || 1,
    preco: num(it?.preco ?? it?.price ?? it?.valor ?? it?.unitPrice ?? 0),
  }));
  const total = num(order?.total ?? order?.valorTotal ?? order?.amount ?? norm.reduce((s: number, i: any) => s + i.preco * i.qtd, 0));
  const canal = (order?.salesChannel || order?.type || "anotaai").toString().toLowerCase().includes("ifood") ? "ifood" : "anotaai";

  const clienteId = await upsertCliente(sb, order);

  const { data: ped } = await sb.from("pedidos").insert({ numero_pedido: ref, canal, subtotal: total, total, status: "concluido", cliente_id: clienteId, observacoes: "Importado via Anota AI" }).select().single();
  if (!ped) return { erro: "falha ao criar pedido" };

  const { data: produtos } = await sb.from("produtos").select("id,nome,codigo_externo");
  let casados = 0; const naoMapeados: string[] = [];
  for (const it of norm) {
    const low = it.nome.toLowerCase();
    const prod = (produtos || []).find((x: any) => it.extId && x.codigo_externo && x.codigo_externo === it.extId)
      || (produtos || []).find((x: any) => (x.nome || "").toLowerCase() === low)
      || (produtos || []).find((x: any) => low && (x.nome || "").toLowerCase().includes(low.slice(0, 12)));
    await sb.from("itens_pedido").insert({ pedido_id: ped.id, produto_id: prod ? prod.id : null, quantidade: Math.round(it.qtd) || 1, preco_unitario: it.preco, preco_total: it.preco * it.qtd, observacoes: prod ? null : ("Sem match: " + it.nome) });
    if (prod) casados++; else naoMapeados.push(it.nome);
  }
  return { pedido: ref, itens: norm.length, casados, cliente: clienteId ? "vinculado" : "sem cliente", nao_mapeados: naoMapeados };
}
