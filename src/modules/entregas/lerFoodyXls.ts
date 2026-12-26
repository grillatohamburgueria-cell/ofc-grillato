// Lê o "Relatório detalhado" do Foody NO APARELHO. O arquivo é .xls antigo (BIFF/OLE2), que a
// biblioteca `read-excel-file` (usada no iFood) NÃO abre — por isso usamos a `xlsx` (SheetJS).
// A lib só é baixada quando a pessoa escolhe um arquivo (import dinâmico, servido pelo próprio
// site: respeita a CSP, sem CDN e sem worker).
import { lerRelatorioFoody, type LeituraFoody } from './foodyRelatorio'

export async function lerArquivoFoody(arquivo: File): Promise<LeituraFoody> {
  if (/\.(xlsx|csv|pdf|ofx)$/i.test(arquivo.name)) {
    return { ok: false, erro: `O arquivo "${arquivo.name}" não é o relatório do Foody (.xls). No Foody, baixe o "Relatório detalhado" de entregas (ele vem em .xls).` }
  }
  if (!/\.xls$/i.test(arquivo.name)) {
    return { ok: false, erro: `O arquivo "${arquivo.name}" não parece o "Relatório detalhado" do Foody (.xls).` }
  }
  if (arquivo.size > 20 * 1024 * 1024) return { ok: false, erro: 'Arquivo grande demais (mais de 20 MB). Baixe um período menor no Foody.' }
  try {
    const XLSX = await import('xlsx')
    const wb = XLSX.read(await arquivo.arrayBuffer(), { type: 'array', cellDates: true })
    const nome = wb.SheetNames[0]
    const ws = nome ? wb.Sheets[nome] : undefined
    if (!ws) return { ok: false, erro: 'O arquivo está vazio ou não tem nenhuma aba.' }
    const linhas = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null, blankrows: false })
    return lerRelatorioFoody(linhas)
  } catch (e) {
    return { ok: false, erro: `Não consegui abrir o arquivo: ${(e as Error)?.message ?? e}. Baixe o relatório de novo no Foody e tente outra vez.` }
  }
}
