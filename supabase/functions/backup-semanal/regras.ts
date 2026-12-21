// Regras puras da cópia de segurança (testadas em regras.test.ts).

export const MANTER = 8; // últimas 8 cópias (uma por semana = 8 semanas)
export const PADRAO_NOME = /^copia-\d{4}-\d{2}-\d{2}-\d{4}(-manual)?\.json\.gz$/;
export const OMITIDAS = ["anotaai_eventos", "nfe_webhook_eventos", "foody_eventos", "suporte_conversas", "suporte_mensagens", "push_inscricoes", "alertas_enviados"];

/** Nome do arquivo com data e hora de São Paulo: copia-2026-12-20-0420.json.gz */
export function nomeArquivo(agora: Date, manual = false): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(agora).map((x) => [x.type, x.value]));
  return `copia-${p.year}-${p.month}-${p.day}-${p.hour}${p.minute}${manual ? "-manual" : ""}.json.gz`;
}

export function nomeValido(nome: unknown): nome is string {
  return typeof nome === "string" && PADRAO_NOME.test(nome);
}

export const MANTER_MANUAIS = 2;

/**
 * Quais arquivos apagar: ficam as `manter` cópias semanais mais novas e as 2 manuais mais novas
 * (o nome ordena pela data; manual não empurra a semanal para fora).
 */
export function paraApagar(nomes: string[], manter = MANTER, manterManuais = MANTER_MANUAIS): string[] {
  const copias = nomes.filter((n) => PADRAO_NOME.test(n)).sort().reverse();
  const semanais = copias.filter((n) => !n.includes("-manual"));
  const manuais = copias.filter((n) => n.includes("-manual"));
  return [...semanais.slice(Math.max(0, manter)), ...manuais.slice(Math.max(0, manterManuais))];
}

/** Data legível a partir do nome: "20/12/2026 04:20". */
export function dataDoNome(nome: string): string | null {
  const m = nome.match(/^copia-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : null;
}

/**
 * Escreve o JSON da cópia aos pedaços (sem montar tudo na memória):
 * {"formato":...,"gerado_em":...,"omitidas":[...],"tabelas":{"t1":[...],"t2":[...]},"contagem":{...}}
 */
export async function escreverCopia(
  escrever: (texto: string) => Promise<void>,
  tabelas: string[],
  pagina: (tabela: string, offset: number) => Promise<unknown[]>,
  geradoEm: string,
  tamanhoPagina = 2000,
): Promise<Record<string, number>> {
  const contagem: Record<string, number> = {};
  await escrever(`{"formato":"grillato-backup-v1","gerado_em":${JSON.stringify(geradoEm)},"omitidas":${JSON.stringify(OMITIDAS)},"tabelas":{`);
  for (let t = 0; t < tabelas.length; t++) {
    const nome = tabelas[t];
    await escrever(`${t ? "," : ""}${JSON.stringify(nome)}:[`);
    let n = 0;
    for (let offset = 0; ; offset += tamanhoPagina) {
      const linhas = await pagina(nome, offset);
      if (linhas.length) await escrever((n ? "," : "") + linhas.map((l) => JSON.stringify(l)).join(","));
      n += linhas.length;
      if (linhas.length < tamanhoPagina) break;
    }
    contagem[nome] = n;
    await escrever("]");
  }
  await escrever(`},"contagem":${JSON.stringify(contagem)}}`);
  return contagem;
}
