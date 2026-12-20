// webhook-nfe: recebe notificações de status de NF-e (autorizado/rejeitado/denegado/cancelado).
// Segurança (versão do repositório — publicar só depois de definir NFE_WEBHOOK_TOKEN):
// - Falha FECHADA: sem o segredo NFE_WEBHOOK_TOKEN, recusa tudo (antes aceitava qualquer um).
// - Token comparado em tempo constante; 10 erros por IP a cada 15 min bloqueiam o IP.
// - Corpo limitado a 256 KB; mensagens de erro não expõem detalhes do banco.
import { erroInterno, falha, iguaisSeguro, ipDe, lerJson, limiteLivre, registrarTentativa, resposta, servico } from "../_shared/seguranca.ts";

const txt = (x: unknown): string | null => {
  if (x == null) return null;
  const s = String(x).trim().slice(0, 2000);
  return s.length ? s : null;
};

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return resposta(req, falha("Use POST."), 405);
  const ip = ipDe(req);
  try {
    const expected = Deno.env.get("NFE_WEBHOOK_TOKEN") ?? "";
    if (expected.length < 16) return resposta(req, falha("Webhook não configurado."), 503);
    if (!(await limiteLivre(`webhook_nfe:${ip}`, 10, 900))) return resposta(req, falha("Muitas tentativas."), 429);
    const provided = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!(await iguaisSeguro(provided, expected))) {
      await registrarTentativa(`webhook_nfe:${ip}`);
      return resposta(req, falha("Não autorizado."), 401);
    }

    const body = await lerJson(req, 256_000);
    if (body instanceof Response) return body;
    const cnpj_emitente = txt(body.cnpj_emitente);
    const ref = txt(body.ref);
    const status = txt(body.status);
    if (!cnpj_emitente || !ref || !status) return resposta(req, falha("Campos obrigatórios ausentes: cnpj_emitente, ref, status."), 400);

    const { data, error } = await servico().from("nfe_webhook_eventos").insert({
      cnpj_emitente, ref, status,
      status_sefaz: txt(body.status_sefaz), mensagem_sefaz: txt(body.mensagem_sefaz),
      chave_nfe: txt(body.chave_nfe), numero: txt(body.numero), serie: txt(body.serie),
      protocolo: txt(body.protocolo), caminho_xml_nota_fiscal: txt(body.caminho_xml_nota_fiscal),
      caminho_danfe: txt(body.caminho_danfe), payload: body,
    }).select("id").single();
    if (error) return erroInterno(req, error, "Falha ao gravar evento.");
    return resposta(req, { ok: true, id: data.id, ref, status });
  } catch (e) {
    return erroInterno(req, e);
  }
});
