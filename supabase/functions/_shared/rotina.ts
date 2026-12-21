// Chamada vinda de uma rotina agendada (pg_cron + pg_net), no mesmo padrão da Pluggy:
// header x-cron-token igual a configuracoes[<chave>].valor.token (32+ caracteres, só no banco).
import { iguaisSeguro, ipDe, limiteLivre, registrarTentativa, servico } from "./seguranca.ts";

export const HEADER_ROTINA = "x-cron-token";

/**
 * null = não veio o header (seguir com login de usuário);
 * true = rotina autorizada; false = token errado ou bloqueado por tentativas.
 */
export async function rotinaAutorizada(req: Request, chaveConfig: string): Promise<boolean | null> {
  const enviado = req.headers.get(HEADER_ROTINA);
  if (!enviado) return null;
  const ip = ipDe(req);
  const chaveLimite = `${chaveConfig}:${ip}`;
  if (!(await limiteLivre(chaveLimite, 5, 900))) return false;
  const { data } = await servico().from("configuracoes").select("valor").eq("chave", chaveConfig).maybeSingle();
  const token = (data?.valor as Record<string, unknown> | null)?.token;
  if (typeof token === "string" && token.length >= 32 && (await iguaisSeguro(enviado, token))) return true;
  await registrarTentativa(chaveLimite);
  return false;
}
