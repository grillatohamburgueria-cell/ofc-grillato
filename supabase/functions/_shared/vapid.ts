// De onde vêm as chaves VAPID (função pura com dependências injetadas; testada em vapid.test.ts).
// Ordem: 1) Secrets VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY; 2) linha em seguranca.vapid_chaves;
// 3) nada configurado: gera um par novo, grava no banco (só se ainda estiver vazio) e usa.
// Assim ninguém precisa ver nem copiar a chave privada.
import { assuntoValido, type ChavesVapid, gerarChavesVapid, validarChaves } from "./webpush.ts";

/** Contato padrão quando VAPID_SUBJECT não foi configurado (domínio .invalid: sem e-mail real no repositório). */
export const ASSUNTO_PADRAO = "https://grillatohamburgueria-cell.github.io/ofc-grillato/";

export type FontesVapid = {
  env: { publica?: string; privada?: string; assunto?: string };
  lerBanco: () => Promise<ChavesVapid | null>;
  /** Grava só se a tabela estiver vazia e devolve a linha que ficou (a nossa ou a de outra execução). */
  salvarBanco: (c: ChavesVapid) => Promise<ChavesVapid | null>;
  gerar?: () => Promise<{ publica: string; privada: string }>;
  log?: (msg: string) => void;
};

export type Origem = "secrets" | "banco" | "gerada";

export async function resolverChaves(f: FontesVapid): Promise<{ chaves: ChavesVapid; origem: Origem } | null> {
  const log = f.log ?? (() => {});
  const assuntoEnv = (f.env.assunto ?? "").trim();
  if (assuntoEnv && !assuntoValido(assuntoEnv)) log("VAPID_SUBJECT inválido; usando o contato padrão.");
  const assunto = assuntoValido(assuntoEnv) ? assuntoEnv : ASSUNTO_PADRAO;

  // 1) Secrets: se o administrador configurou, vale isso (inválido = erro, não gera outra por cima).
  if (f.env.publica && f.env.privada) {
    const c = { publica: f.env.publica.trim(), privada: f.env.privada.trim(), assunto };
    const erro = validarChaves(c);
    if (erro) { log(`VAPID (secrets): ${erro}`); return null; }
    return { chaves: c, origem: "secrets" };
  }

  // 2) Banco.
  const doBanco = await f.lerBanco();
  if (doBanco) {
    const erro = validarChaves(doBanco);
    if (erro) { log(`VAPID (banco): ${erro}`); return null; }
    return { chaves: doBanco, origem: "banco" };
  }

  // 3) Primeira vez: gera, grava (sem sobrescrever) e usa a linha que ficou no banco.
  const par = await (f.gerar ?? gerarChavesVapid)();
  const ficou = await f.salvarBanco({ ...par, assunto });
  if (!ficou) { log("VAPID: não foi possível gravar as chaves geradas."); return null; }
  const erro = validarChaves(ficou);
  if (erro) { log(`VAPID (gerada): ${erro}`); return null; }
  log(ficou.publica === par.publica ? "VAPID: par novo gerado e guardado no banco." : "VAPID: outra execução gerou antes; usando as chaves dela.");
  return { chaves: ficou, origem: ficou.publica === par.publica ? "gerada" : "banco" };
}
