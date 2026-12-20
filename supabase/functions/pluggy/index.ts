// Integração Open Finance (Pluggy) do GRILLATO OS.
//
// POST { action: "connect_token", itemId? }  → token para abrir o Pluggy Connect no navegador
// POST { action: "sync", add_item_id? }       → importa contas, saldos e extrato (até 90 dias)
//
// Quem pode chamar:
//   - usuário logado no GRILLATO OS (Authorization: Bearer <jwt>), autorizado e não operador;
//   - a rotina diária (header x-cron-token igual a configuracoes[pluggy_cron].valor.token), só para "sync".
//
// Segredos necessários no Supabase: PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET.
import { consumirLimite, cors, exigirUsuario, iguaisSeguro, ipDe, lerJson, limiteLivre, registrarTentativa, resposta, servico } from "../_shared/seguranca.ts";

const PLUGGY = "https://api.pluggy.ai";
const EXTRA = "x-cron-token";
const json = (req: Request, obj: unknown, status = 200) => resposta(req, obj, status, EXTRA);
const sb = servico();
const ITEM_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function quemChamou(req: Request): Promise<"usuario" | "cron" | Response> {
  const enviado = req.headers.get("x-cron-token");
  if (enviado) {
    const ip = ipDe(req);
    if (!(await limiteLivre(`pluggy_cron:${ip}`, 5, 900))) return json(req, { erro: "Muitas tentativas." }, 429);
    const { data } = await sb.from("configuracoes").select("valor").eq("chave", "pluggy_cron").maybeSingle();
    const token = (data?.valor as Record<string, unknown> | null)?.token;
    if (typeof token === "string" && token.length >= 32 && (await iguaisSeguro(enviado, token))) return "cron";
    await registrarTentativa(`pluggy_cron:${ip}`);
    return json(req, { erro: "Não autorizado." }, 401);
  }
  const s = await exigirUsuario(req, { bloquearOperador: true });
  if (s instanceof Response) return s;
  if (!(await consumirLimite(`pluggy:${s.user.id}`, 60, 3600))) return json(req, { erro: "Muitas sincronizações seguidas. Aguarde." }, 429);
  return "usuario";
}

async function pluggyKey(): Promise<string> {
  const clientId = Deno.env.get("PLUGGY_CLIENT_ID");
  const clientSecret = Deno.env.get("PLUGGY_CLIENT_SECRET");
  if (!clientId || !clientSecret) throw new Error("Faltam os segredos PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET no Supabase.");
  const r = await fetch(`${PLUGGY}/auth`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ clientId, clientSecret }),
  });
  const t = await r.text();
  if (!r.ok) { console.error(`pluggy auth ${r.status}: ${t.slice(0, 300)}`); throw new Error(`A Pluggy recusou as credenciais (${r.status}).`); }
  const key = JSON.parse(t)?.apiKey;
  if (!key) throw new Error("A Pluggy não devolveu a chave de acesso.");
  return key;
}

async function pget(key: string, path: string, params: Record<string, string | number> = {}) {
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
  const r = await fetch(`${PLUGGY}/${path}${qs ? "?" + qs : ""}`, { headers: { "X-API-KEY": key, Accept: "application/json" } });
  if (!r.ok) { console.error(`pluggy ${path} ${r.status}: ${(await r.text()).slice(0, 300)}`); throw new Error(`A Pluggy respondeu ${r.status} em ${path.split("?")[0]}.`); }
  return await r.json();
}

async function lerConfig() {
  const { data } = await sb.from("configuracoes").select("id, valor").eq("chave", "pluggy").maybeSingle();
  const valor = (data?.valor ?? {}) as Record<string, unknown>;
  const itemIds = Array.isArray(valor.item_ids) ? (valor.item_ids as string[]) : [];
  return { id: data?.id as string | undefined, valor, itemIds };
}

async function salvarConfig(id: string | undefined, valor: Record<string, unknown>) {
  if (id) await sb.from("configuracoes").update({ valor, updated_at: new Date().toISOString() }).eq("id", id);
  else await sb.from("configuracoes").insert({ chave: "pluggy", valor, descricao: "Open Finance (Pluggy)" });
}

const dia = (d: Date) => d.toISOString().slice(0, 10);

async function sincronizar(addItemId?: string) {
  const key = await pluggyKey();
  const cfg = await lerConfig();
  if (addItemId && !cfg.itemIds.includes(addItemId)) cfg.itemIds.push(addItemId);
  // Também pega conexões feitas pelo Pluggy Connect que não voltaram para a página (comum no celular).
  try {
    let after: string | null = null, n = 0;
    do {
      const params: Record<string, string> = { clientUserId: "grillato" };
      if (after) params.after = after;
      const r = await pget(key, "v2/items", params);
      for (const it of r.results ?? []) if (it?.id && !cfg.itemIds.includes(it.id)) cfg.itemIds.push(it.id);
      after = r.next ? new URL(r.next, PLUGGY).searchParams.get("after") : null;
      n++;
    } while (after && n < 10);
  } catch (_) { /* lista de conexões é opcional */ }

  const resumo = { itens: cfg.itemIds.length, contas: 0, transacoes: 0, erros: [] as string[] };
  const contasCfg: unknown[] = [];
  let saldoBancos = 0;

  for (const itemId of cfg.itemIds) {
    try {
      const item = await pget(key, `items/${itemId}`).catch(() => null);
      const conector = item?.connector?.name ?? null;
      const banco = conector && !/meu ?pluggy/i.test(conector) ? conector : null;
      const contas = (await pget(key, "accounts", { itemId })).results ?? [];
      for (const ac of contas) {
        const nome = String(ac.marketingName || ac.name || ac.type).replace(/\s*-\s*Institui[çc][ãa]o de Pagamento/i, "").replace(/\s*S\.A\.?/i, "") + (String(ac.subtype).toUpperCase() === "SAVINGS_ACCOUNT" ? " · Poupança" : "");
        const saldo = typeof ac.balance === "number" ? ac.balance : null;
        const { data: conta, error: ec } = await sb
          .from("contas_bancarias")
          .upsert(
            {
              pluggy_account_id: ac.id,
              pluggy_item_id: itemId,
              nome: !banco ? nome : nome.toLowerCase().startsWith(banco.toLowerCase()) ? banco + nome.slice(banco.length) : `${banco} · ${nome}`,
              tipo: ac.type === "CREDIT" ? "cartao_credito" : (ac.subtype || "conta_corrente").toLowerCase(),
              banco,
              numero: ac.number ?? null,
              saldo_atual: saldo,
              saldo_atualizado_em: new Date().toISOString(),
              ativo: true,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "pluggy_account_id" },
          )
          .select("id")
          .single();
        if (ec || !conta) { resumo.erros.push(`Conta ${nome}: ${ec?.message ?? "não gravada"}`); continue; }
        resumo.contas++;
        contasCfg.push({ id: ac.id, nome, tipo: ac.type, saldo });
        if (ac.type === "BANK" && saldo != null) saldoBancos += saldo;

        // Extrato: desde a última transação importada (com 7 dias de folga) ou 90 dias atrás.
        const { data: ultima } = await sb.from("extrato_bancario").select("data")
          .eq("conta_bancaria_id", conta.id).order("data", { ascending: false }).limit(1).maybeSingle();
        const desde = new Date();
        if (ultima?.data) desde.setTime(new Date(ultima.data + "T00:00:00Z").getTime() - 7 * 86400000);
        else desde.setUTCDate(desde.getUTCDate() - 90);

        // /v2/transactions com paginação por cursor (o endpoint antigo foi desativado pela Pluggy).
        let after: string | null = null;
        let paginas = 0;
        do {
          const params: Record<string, string> = { accountId: ac.id, dateFrom: dia(desde) };
          if (after) params.after = after;
          const r = await pget(key, "v2/transactions", params);
          const linhas = (r.results ?? []).map((t: Record<string, any>) => ({
            pluggy_tx_id: t.id,
            conta_bancaria_id: conta.id,
            data: String(t.date).slice(0, 10),
            descricao: t.description ?? t.descriptionRaw ?? null,
            valor: t.type === "DEBIT" ? -Math.abs(Number(t.amount)) : Math.abs(Number(t.amount)),
            tipo: t.type ?? null,
            categoria_pluggy: t.category ?? null,
            status: t.status ?? null,
            saldo_apos: typeof t.balance === "number" ? t.balance : null,
            payload: t,
          }));
          if (linhas.length) {
            const { error: et } = await sb.from("extrato_bancario").upsert(linhas, { onConflict: "pluggy_tx_id" });
            if (et) resumo.erros.push(`Extrato ${nome}: ${et.message}`);
            else resumo.transacoes += linhas.length;
          }
          after = r.next ? new URL(r.next, PLUGGY).searchParams.get("after") : null;
          paginas++;
        } while (after && paginas < 50);
      }
    } catch (e) {
      resumo.erros.push(`Conexão ${itemId}: ${(e as Error).message}`);
    }
  }

  await salvarConfig(cfg.id, {
    ...cfg.valor,
    item_ids: cfg.itemIds,
    contas: contasCfg,
    saldo_total: saldoBancos,
    atualizado_em: new Date().toISOString(),
    ultimo_resultado: resumo,
  });
  return resumo;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req, EXTRA) });
  if (req.method !== "POST") return json(req, { erro: "Use POST" }, 405);
  const quem = await quemChamou(req);
  if (quem instanceof Response) return quem;
  const body = await lerJson(req, 10_000);
  if (body instanceof Response) return body;
  try {
    if (body.action === "connect_token") {
      if (quem !== "usuario") return json(req, { erro: "Não autorizado" }, 401);
      const itemId = typeof body.itemId === "string" && ITEM_ID.test(body.itemId) ? body.itemId : undefined;
      const key = await pluggyKey();
      const r = await fetch(`${PLUGGY}/connect_token`, {
        method: "POST",
        headers: { "X-API-KEY": key, "content-type": "application/json" },
        body: JSON.stringify({ itemId, options: { clientUserId: "grillato" } }),
      });
      const t = await r.text();
      if (!r.ok) { console.error(`connect_token ${r.status}: ${t.slice(0, 300)}`); return json(req, { erro: `A Pluggy não gerou o acesso (${r.status}).` }, 502); }
      return json(req, { connectToken: JSON.parse(t).accessToken });
    }
    if (body.action === "sync") {
      const add = typeof body.add_item_id === "string" && ITEM_ID.test(body.add_item_id) ? body.add_item_id : undefined;
      return json(req, { ok: true, ...(await sincronizar(add)) });
    }
    return json(req, { erro: "Ação desconhecida" }, 400);
  } catch (e) {
    console.error(e);
    return json(req, { erro: (e as Error).message }, 500);
  }
});
