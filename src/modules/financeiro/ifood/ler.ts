// Lê o .xlsx no próprio aparelho. A biblioteca só é baixada quando a pessoa escolhe um arquivo
// (import dinâmico, servido pelo próprio site: respeita a CSP, sem CDN e sem worker).
import { lerRelatorio, type Leitura } from './relatorio'

export async function lerArquivoIfood(arquivo: File): Promise<Leitura> {
  if (!/\.xlsx$/i.test(arquivo.name)) {
    if (/\.(csv|xls|pdf|ofx)$/i.test(arquivo.name)) {
      return { ok: false, erro: `O arquivo "${arquivo.name}" não é Excel (.xlsx). No Portal do Parceiro, em Financeiro, toque em Exportar e escolha Excel.` }
    }
    return { ok: false, erro: `O arquivo "${arquivo.name}" não é o Excel (.xlsx) do relatório do iFood.` }
  }
  if (arquivo.size > 20 * 1024 * 1024) return { ok: false, erro: 'Arquivo grande demais (mais de 20 MB). Exporte um mês por vez.' }
  try {
    const { readSheet } = await import('read-excel-file/universal-single-thread')
    const linhas = await readSheet(await arquivo.arrayBuffer())
    return lerRelatorio(linhas as unknown[][])
  } catch (e) {
    return { ok: false, erro: `Não consegui abrir o Excel: ${(e as Error)?.message ?? e}. Baixe o arquivo de novo no portal e tente outra vez.` }
  }
}
