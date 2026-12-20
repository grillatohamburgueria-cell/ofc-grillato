// crud: ações administrativas por PIN (painel legado).
// Segurança:
// - O PIN vem SOMENTE do segredo ADMIN_PIN (mínimo 8 caracteres). Sem o segredo, a função
//   recusa tudo (falha fechada). Nenhum PIN fica no código.
// - Comparação em tempo constante.
// - Limite de força bruta no banco: 5 erros por IP em 15 min e 20 erros no total em 15 min
//   (trava também ataques distribuídos/IA com muitos IPs).
// - Toda tentativa errada e toda ação (inclusive exclusões) vai para auditoria_acesso.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { auditar, erroInterno, falha, iguaisSeguro, ipDe, lerJson, limiteLivre, preflight, registrarTentativa, resposta } from "../_shared/seguranca.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const JANELA = 900;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  const ip = ipDe(req);
  try {
    const ADMIN_PIN = Deno.env.get("ADMIN_PIN") ?? "";
    if (ADMIN_PIN.length < 8) return resposta(req, falha("Função desativada: PIN de administrador não configurado."), 503);

    if (!(await limiteLivre(`pin_crud:${ip}`, 5, JANELA)) || !(await limiteLivre("pin_crud:global", 20, JANELA))) {
      await auditar("PIN_BLOQUEADO", { alvo: "crud", ip });
      return resposta(req, falha("Muitas tentativas. Aguarde 15 minutos."), 429);
    }

    const body = await lerJson(req, 200_000);
    if (body instanceof Response) return body;
    const { action, data, id, pin } = body as { action?: string; data?: Record<string, any>; id?: string; pin?: unknown };
    if (!(await iguaisSeguro(String(pin ?? ""), ADMIN_PIN))) {
      await registrarTentativa(`pin_crud:${ip}`);
      await registrarTentativa("pin_crud:global");
      await auditar("PIN_INVALIDO", { alvo: "crud", ip });
      return resposta(req, falha("PIN inválido."), 401);
    }
    await auditar("PIN_USO", { alvo: "crud", alvoId: String(action ?? ""), ip, detalhe: { id: id ?? null } });

    switch (action) {
      case "list_data": {
        const [ins, forns, nfPend, metas, fechUlt] = await Promise.all([
          sb.from("insumos").select("id,nome,unidade_compra,unidade_uso,estoque_atual,estoque_minimo,custo_unitario").eq("ativo", true).order("nome"),
          sb.from("fornecedores").select("id,nome,cnpj").order("nome"),
          sb.from("nf_entrada").select("id,numero_nf,valor_total,data_emissao,fornecedor_id,fornecedores(nome),nf_entrada_item(id,descricao_xml,ean,unidade_xml,quantidade,valor_total,status_match,insumo_id)").eq("status", "pendente"),
          sb.from("metas_diarias").select("*").eq("data", new Date().toISOString().slice(0, 10)).maybeSingle(),
          sb.from("fechamentos_diarios").select("*").order("data", { ascending: false }).limit(1).maybeSingle(),
        ]);
        return resposta(req, { insumos: ins.data ?? [], fornecedores: forns.data ?? [], nf_pendentes: nfPend.data ?? [], meta_hoje: metas.data, ultimo_fechamento: fechUlt.data });
      }
      case "save_fechamento": {
        const d = data ?? {};
        const lb = (d.faturamento_bruto || 0) - (d.custo_insumos || 0) - (d.custo_fixo_dia || 0) - (d.taxas_plataforma || 0);
        const { error: e } = await sb.from("fechamentos_diarios").upsert({ ...d, lucro_bruto: parseFloat(lb.toFixed(2)) }, { onConflict: "data" });
        if (e) throw e;
        return resposta(req, { ok: true });
      }
      case "save_meta": {
        const { error: e } = await sb.from("metas_diarias").upsert(data ?? {}, { onConflict: "data" });
        if (e) throw e;
        return resposta(req, { ok: true });
      }
      case "ajuste_estoque": {
        const d = data ?? {};
        if (!UUID.test(String(d.insumo_id ?? ""))) return resposta(req, falha("Insumo inválido."), 400);
        const { data: ins2 } = await sb.from("insumos").select("estoque_atual").eq("id", d.insumo_id).single();
        const novo = parseFloat(((ins2?.estoque_atual || 0) + parseFloat(d.delta)).toFixed(6));
        await sb.from("movimentacoes_estoque").insert({ insumo_id: d.insumo_id, tipo: "ajuste", quantidade: Math.abs(parseFloat(d.delta)), saldo_apos: novo, observacao: String(d.obs || "Ajuste manual").slice(0, 300) });
        await sb.from("insumos").update({ estoque_atual: novo, updated_at: new Date().toISOString() }).eq("id", d.insumo_id);
        return resposta(req, { ok: true, novo_saldo: novo });
      }
      case "delete_nf": {
        if (!UUID.test(String(id ?? ""))) return resposta(req, falha("Nota inválida."), 400);
        const { error: e } = await sb.from("nf_entrada").delete().eq("id", id);
        if (e) throw e;
        return resposta(req, { ok: true });
      }
      case "map_item": {
        const d = data ?? {};
        const fator = parseFloat(d.fator) || 1;
        const qtdConv = parseFloat(((d.quantidade || 0) * fator).toFixed(6));
        await sb.from("nf_entrada_item").update({ insumo_id: d.insumo_id, fator, qtd_convertida: qtdConv, status_match: "confirmado" }).eq("id", d.item_id);
        if (d.criar_depara) {
          await sb.from("depara_nf_insumo").upsert({
            fornecedor_id: d.fornecedor_id, ean: d.ean || null,
            descricao_xml: d.descricao_xml, descricao_norm: String(d.descricao_xml || "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim(),
            insumo_id: d.insumo_id, unidade_xml: d.unidade_xml, fator_conversao_nf: fator, ativo: true,
          }, { ignoreDuplicates: true });
        }
        const { data: notaId } = await sb.rpc("commit_nf_entrada", { p_id: d.nf_entrada_id });
        return resposta(req, { ok: true, committed: !!notaId, nota_id: notaId });
      }
      case "add_insumo": {
        const d = data ?? {};
        const { data: ins3, error: e3 } = await sb.from("insumos").insert({ ...d, estoque_atual: 0, custo_unitario: 0 }).select("id").single();
        if (e3) throw e3;
        return resposta(req, { ok: true, id: ins3.id });
      }
      default:
        return resposta(req, falha("Ação desconhecida."), 400);
    }
  } catch (e) {
    return erroInterno(req, e);
  }
});
