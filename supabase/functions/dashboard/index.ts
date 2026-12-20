// dashboard: resumo financeiro e operacional (caixa, CMV, estoque, DRE, metas, NF pendentes).
// Antes respondia a QUALQUER pessoa na internet com service_role. Agora exige login autorizado
// e não operador; limite de 120 consultas/hora por usuário.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { consumirLimite, erroInterno, exigirUsuario, falha, preflight, resposta } from "../_shared/seguranca.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

Deno.serve(async (req: Request) => {
  if (req.method === "GET") return resposta(req, falha("Use POST com login."), 405);
  const pre = preflight(req);
  if (pre) return pre;
  try {
    const s = await exigirUsuario(req, { bloquearOperador: true });
    if (s instanceof Response) return s;
    if (!(await consumirLimite(`dashboard:${s.user.id}`, 120, 3600))) return resposta(req, falha("Muitas consultas. Aguarde."), 429);

    const [caixa, cmv, estoque, precos, dre, meta, nfPend, eficiencia] = await Promise.all([
      sb.from("v_caixa_livre").select("*"),
      sb.from("v_cmv_produto").select("*").order("cmv_pct", { ascending: false }),
      sb.from("v_estoque_alerta").select("*").order("dias_ate_ruptura", { ascending: true, nullsFirst: false }),
      sb.from("v_alerta_precos").select("*").order("variacao_pct", { ascending: false }),
      sb.from("v_dre_periodo").select("*").order("mes", { ascending: false }).limit(6),
      sb.from("v_meta_hoje").select("*"),
      sb.from("v_nf_pendentes").select("*"),
      sb.from("v_eficiencia").select("*").limit(7),
    ]);
    return resposta(req, {
      caixa: caixa.data?.[0] ?? null,
      cmv_produtos: cmv.data ?? [],
      estoque_alertas: estoque.data ?? [],
      alerta_precos: precos.data ?? [],
      dre: dre.data ?? [],
      meta_hoje: meta.data?.[0] ?? null,
      nf_pendentes: nfPend.data ?? [],
      eficiencia: eficiencia.data ?? [],
      ts: new Date().toISOString(),
    });
  } catch (e) {
    return erroInterno(req, e);
  }
});
