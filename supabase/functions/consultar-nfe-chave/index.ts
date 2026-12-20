// consultar-nfe-chave: diagnóstico — consulta uma NF-e recebida pela chave na Focus NFe.
// Exige login autorizado e não operador; 60 consultas/hora por usuário.
// Segredo: FOCUSNFE_TOKEN (opcional FOCUSNFE_BASE).
import { consumirLimite, erroInterno, exigirUsuario, falha, lerJson, preflight, resposta } from "../_shared/seguranca.ts";

Deno.serve(async (req: Request) => {
  const pre = preflight(req);
  if (pre) return pre;
  try {
    const s = await exigirUsuario(req, { bloquearOperador: true });
    if (s instanceof Response) return s;
    if (!(await consumirLimite(`nfe_chave:${s.user.id}`, 60, 3600))) return resposta(req, falha("Muitas consultas. Aguarde."), 429);

    const token = Deno.env.get("FOCUSNFE_TOKEN");
    if (!token) return resposta(req, falha("Consulta de NF-e não configurada no servidor."), 503);

    const body = await lerJson(req, 2000);
    if (body instanceof Response) return body;
    const chave = String(body.chave ?? "").replace(/\D/g, "");
    const cnpj = String(body.cnpj ?? "").replace(/\D/g, "");
    if (chave.length !== 44) return resposta(req, falha("A chave deve ter 44 dígitos."), 400);
    if (cnpj && cnpj.length !== 14) return resposta(req, falha("CNPJ inválido."), 400);

    const base = Deno.env.get("FOCUSNFE_BASE") || "https://api.focusnfe.com.br/v2";
    const url = `${base}/nfes_recebidas/${chave}${cnpj ? `?cnpj=${cnpj}` : ""}`;
    const resp = await fetch(url, { headers: { Authorization: "Basic " + btoa(token + ":"), Accept: "application/json" } });
    const text = await resp.text();
    return resposta(req, { focus_status: resp.status, body: text.slice(0, 4000) });
  } catch (e) {
    return erroInterno(req, e);
  }
});
