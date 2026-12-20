// painel-ops: API do painel legado por PIN (estoque, vendas, NF, cadastro) com service_role.
// Segurança (versão do repositório — NÃO publicar antes de definir os segredos):
// - PINs SOMENTE em segredos: ADMIN_PIN (papel admin) e CAIXA_PIN (papel caixa), mínimo 8
//   caracteres cada. Sem segredo, aquele papel fica desligado (falha fechada). Nenhum PIN no código.
// - Comparação em tempo constante; limite de força bruta no banco: 5 erros por IP e 20 no
//   total a cada 15 min (vale para ataques distribuídos/IA).
// - Usos de PIN e ações de cadastro/remoção vão para auditoria_acesso.
import { auditar, erroInterno, falha, iguaisSeguro, ipDe, lerJson, limiteLivre, preflight, registrarTentativa, resposta, servico } from "../_shared/seguranca.ts";

const JANELA = 900;
const MUTACOES = new Set(["remover_insumo", "remover_fornecedor", "remover_produto", "nf_commit", "nf_dismiss", "faturamento", "set_ficha", "novo_produto", "novo_insumo", "novo_fornecedor", "ajuste", "perda"]);

async function papelDoPin(pin: string): Promise<"admin" | "caixa" | null> {
  const admin = Deno.env.get("ADMIN_PIN") ?? "";
  const caixa = Deno.env.get("CAIXA_PIN") ?? "";
  // Avalia os dois sempre (tempo constante entre papéis).
  const [ehAdmin, ehCaixa] = await Promise.all([
    admin.length >= 8 ? iguaisSeguro(pin, admin) : Promise.resolve(false),
    caixa.length >= 8 ? iguaisSeguro(pin, caixa) : Promise.resolve(false),
  ]);
  return ehAdmin ? "admin" : ehCaixa ? "caixa" : null;
}

async function rpc(fn: string, args: Record<string, unknown>) {
  const { data, error } = await servico().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
}

Deno.serve(async (req: Request) => {
  const pre = preflight(req);
  if (pre) return pre;
  const ip = ipDe(req);
  try {
    if (!(await limiteLivre(`pin_painel:${ip}`, 5, JANELA)) || !(await limiteLivre("pin_painel:global", 20, JANELA))) {
      await auditar("PIN_BLOQUEADO", { alvo: "painel-ops", ip });
      return resposta(req, falha("Muitas tentativas. Aguarde 15 minutos."), 429);
    }
    const payload = await lerJson(req, 500_000);
    if (payload instanceof Response) return payload;
    const role = await papelDoPin(String(payload.pin ?? ""));
    if (!role) {
      await registrarTentativa(`pin_painel:${ip}`);
      await registrarTentativa("pin_painel:global");
      await auditar("PIN_INVALIDO", { alvo: "painel-ops", ip });
      return resposta(req, falha("PIN inválido."), 401);
    }
    const isAdmin = role === "admin";
    const action = String(payload.action ?? "");
    // deno-lint-ignore no-explicit-any
    const d: any = payload.data ?? {};
    if (MUTACOES.has(action)) await auditar("PIN_USO", { alvo: "painel-ops", alvoId: action, ip, detalhe: { papel: role, id: d.id ?? d.produto_id ?? null } });
    const soAdmin = () => resposta(req, falha("Apenas admin."), 403);
    const ok = (result: unknown) => resposta(req, { ok: true, result });

    switch (action) {
      case "dashboard": {
        // deno-lint-ignore no-explicit-any
        const data: any = await rpc("app_dashboard", {});
        if (!isAdmin && data && typeof data === "object") { delete data.vendas; delete data.nf; delete data.match; }
        return resposta(req, { ok: true, role, data });
      }
      case "produtos": {
        // deno-lint-ignore no-explicit-any
        const data: any = await rpc("app_produtos", {});
        if (!isAdmin && Array.isArray(data)) for (const p of data) { delete p.cmv; delete p.margem_abs; delete p.margem_pct; }
        return resposta(req, { ok: true, role, result: data });
      }
      case "entrada": return ok(await rpc("app_mov", { p_tipo: "entrada", p_itens: d.itens, p_obs: d.obs ?? null }));
      case "perda": return ok(await rpc("app_mov", { p_tipo: "saida_perda", p_itens: d.itens, p_obs: d.obs ?? null }));
      case "ajuste": return ok(await rpc("app_ajuste", { p_itens: d.itens, p_motivo: d.motivo ?? null }));
      case "buscar_codigo": return ok(await rpc("app_buscar_codigo", { p_codigo: d.codigo }));
      case "entrada_bipe": return ok(await rpc("app_entrada_bipe", { p_itens: d.itens }));
      case "set_codigo_barras": return isAdmin ? ok(await rpc("app_set_codigo_barras", { p_id: d.id, p_codigo: d.codigo ?? null })) : soAdmin();
      case "registrar_venda": {
        // deno-lint-ignore no-explicit-any
        const res: any = await rpc("app_registrar_venda", { p_itens: d.itens, p_canal: d.canal ?? null });
        if (!isAdmin && res && typeof res === "object") { delete res.cmv; delete res.margem_abs; delete res.margem_pct; }
        return ok(res);
      }
      case "faturamento": return isAdmin ? ok(await rpc("app_faturamento", { p_data: d.data, p_valor: d.valor })) : soAdmin();
      case "nf_lote": return ok(await rpc("app_receber_nf", { p_numero: d.numero ?? null, p_fornecedor_id: d.fornecedor_id ?? null, p_data: d.data ?? null, p_itens: d.itens }));
      case "nf_lista": return ok(await rpc("app_nf_lista", {}));
      case "nf_detalhe": return ok(await rpc("app_nf_detalhe", { p_nf_id: d.id }));
      case "nf_match": return isAdmin ? ok(await rpc("app_nf_match", { p_item_id: d.item_id, p_insumo_id: d.insumo_id, p_fator: d.fator ?? 1 })) : soAdmin();
      case "nf_ignorar": return isAdmin ? ok(await rpc("app_nf_ignorar", { p_item_id: d.item_id })) : soAdmin();
      case "nf_commit": return isAdmin ? ok(await rpc("app_nf_commit", { p_nf_id: d.id })) : soAdmin();
      case "nf_dismiss": return isAdmin ? ok(await rpc("app_nf_dismiss", { p_nf_id: d.id, p_motivo: d.motivo ?? null })) : soAdmin();
      case "insumos_lista": return ok(await rpc("app_insumos_lista", {}));
      case "novo_insumo": return isAdmin ? ok(await rpc("app_novo_insumo", { p_nome: d.nome, p_unidade: d.unidade ?? null, p_minimo: d.minimo ?? null, p_inicial: d.inicial ?? null, p_codigo_barras: d.codigo_barras ?? null })) : soAdmin();
      case "remover_insumo": return isAdmin ? ok(await rpc("app_remover_insumo", { p_id: d.id })) : soAdmin();
      case "novo_fornecedor": return isAdmin ? ok(await rpc("app_novo_fornecedor", { p_nome: d.nome, p_contato: d.contato ?? null })) : soAdmin();
      case "remover_fornecedor": return isAdmin ? ok(await rpc("app_remover_fornecedor", { p_id: d.id })) : soAdmin();
      case "ficha": return isAdmin ? ok(await rpc("app_ficha", { p_produto: d.produto_id })) : soAdmin();
      case "novo_produto": return isAdmin ? ok(await rpc("app_novo_produto", { p_nome: d.nome, p_preco: d.preco })) : soAdmin();
      case "set_ficha": return isAdmin ? ok(await rpc("app_set_ficha", { p_produto: d.produto_id, p_itens: d.itens })) : soAdmin();
      case "remover_produto": return isAdmin ? ok(await rpc("app_remover_produto", { p_id: d.id })) : soAdmin();
      default: return resposta(req, falha("Ação desconhecida."), 400);
    }
  } catch (e) {
    return erroInterno(req, e, "Não foi possível concluir a ação.", 400);
  }
});
