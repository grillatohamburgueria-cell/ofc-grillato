// Leitura de arquivos de extrato (OFX e CSV) para contas sem Open Finance, como o iFood Pago.
// Tudo é lido no navegador; só as movimentações vão para o banco.

export type MovArquivo = {
  /** Identificador estável para não importar duas vezes. */
  idExterno: string
  data: string // YYYY-MM-DD
  descricao: string
  valor: number // + entrada, − saída
}

export type Leitura = {
  formato: 'OFX' | 'CSV'
  movimentos: MovArquivo[]
  saldoFinal: number | null
  avisos: string[]
}

/** "1.234,56" → 1234.56 · "-1,234.56" → -1234.56 · "R$ 10,00" → 10 · "(10,00)" → -10 */
export function numeroBR(txt: string): number | null {
  let t = (txt ?? '').trim().replace(/R\$|\s/g, '')
  if (!t) return null
  let negativo = false
  if (/^\(.*\)$/.test(t)) { negativo = true; t = t.slice(1, -1) }
  if (t.endsWith('-')) { negativo = true; t = t.slice(0, -1) }
  if (t.startsWith('-')) { negativo = !negativo; t = t.slice(1) }
  if (t.startsWith('+')) t = t.slice(1)
  const virgula = t.lastIndexOf(','), ponto = t.lastIndexOf('.')
  if (virgula > ponto) t = t.replace(/\./g, '').replace(',', '.')
  else t = t.replace(/,/g, '')
  const n = Number(t)
  if (!Number.isFinite(n)) return null
  return negativo ? -n : n
}

/** "20/12/2026", "2026-12-20", "20/12/26", "20261220" → "2026-12-20" */
export function dataBR(txt: string): string | null {
  const t = (txt ?? '').trim()
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/)
  if (m) {
    const ano = m[3].length === 2 ? `20${m[3]}` : m[3]
    return `${ano}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  }
  m = t.match(/^(\d{4})(\d{2})(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  return null
}

/** Hash curto e estável (FNV-1a) para montar o identificador quando o arquivo não traz um. */
function hash(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return h.toString(36)
}

/** Movimentos iguais no mesmo dia (dois Pix de R$ 50 iguais) recebem um contador para não colidir. */
function comIds(lista: Omit<MovArquivo, 'idExterno'>[], prefixo: string, ids?: (string | null)[]): MovArquivo[] {
  const vistos = new Map<string, number>()
  return lista.map((m, i) => {
    if (ids?.[i]) return { ...m, idExterno: `${prefixo}:${ids[i]}` }
    const base = `${m.data}|${m.valor.toFixed(2)}|${m.descricao.toUpperCase()}`
    const n = (vistos.get(base) ?? 0) + 1
    vistos.set(base, n)
    return { ...m, idExterno: `${prefixo}:${hash(base)}:${n}` }
  })
}

// ───────────── OFX ─────────────

function tagOfx(bloco: string, tag: string): string | null {
  const m = bloco.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i'))
  return m ? m[1].trim() : null
}

export function lerOfx(texto: string): Leitura {
  const blocos = texto.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>/i)[0])
  const avisos: string[] = []
  const brutos: Omit<MovArquivo, 'idExterno'>[] = []
  const ids: (string | null)[] = []
  for (const b of blocos) {
    const data = dataBR(tagOfx(b, 'DTPOSTED') ?? '')
    const valor = numeroBR(tagOfx(b, 'TRNAMT') ?? '')
    if (!data || valor == null) { avisos.push('Uma linha do OFX foi ignorada por não ter data ou valor.'); continue }
    const descricao = [tagOfx(b, 'NAME'), tagOfx(b, 'MEMO')].filter(Boolean).join(' | ') || 'Sem descrição'
    brutos.push({ data, valor, descricao })
    ids.push(tagOfx(b, 'FITID'))
  }
  const ledger = texto.match(/<LEDGERBAL>[\s\S]*?<BALAMT>([^<\r\n]+)/i)
  return { formato: 'OFX', movimentos: comIds(brutos, 'ofx', ids), saldoFinal: ledger ? numeroBR(ledger[1]) : null, avisos }
}

// ───────────── CSV ─────────────

function separarLinha(linha: string, sep: string): string[] {
  const out: string[] = []
  let cur = '', aspas = false
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i]
    if (c === '"') { if (aspas && linha[i + 1] === '"') { cur += '"'; i++ } else aspas = !aspas }
    else if (c === sep && !aspas) { out.push(cur); cur = '' }
    else cur += c
  }
  out.push(cur)
  return out.map((s) => s.trim())
}

/** Descrição que indica dinheiro saindo da conta. */
export function ehSaida(descricao: string): boolean {
  const t = norm(descricao)
  if (/(recebid|estorno|devolu|cashback|deposito|rendimento|resgate)/.test(t)) return false
  return /(enviad|taxa|tarifa|pagamento|compra|saque|debito|envio|transferencia para|boleto|fatura)/.test(t)
}

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

export function lerCsv(texto: string): Leitura {
  const linhas = texto.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim())
  const avisos: string[] = []
  if (!linhas.length) return { formato: 'CSV', movimentos: [], saldoFinal: null, avisos: ['O arquivo está vazio.'] }

  // Acha a linha de cabeçalho (bancos costumam colocar títulos antes).
  const sep = [';', ',', '\t'].sort((a, b) => linhas.slice(0, 10).join('').split(b).length - linhas.slice(0, 10).join('').split(a).length)[0]
  let iCab = linhas.findIndex((l) => /data/i.test(norm(l)) && /(valor|credito|debito|entrada|saida|montante)/i.test(norm(l)))
  if (iCab < 0) { avisos.push('Não achei o cabeçalho; usei a primeira linha.'); iCab = 0 }
  const cab = separarLinha(linhas[iCab], sep).map(norm)
  const col = (re: RegExp) => cab.findIndex((c) => re.test(c))
  const cData = col(/^data|^dt|date/)
  const cDesc = col(/descri|historico|lancamento|detalhe|memo|nome|estabelecimento|tipo de transacao/)
  const cValor = col(/^valor|montante|amount|^quantia/)
  const cCred = col(/credito|entrada/)
  const cDeb = col(/debito|saida/)
  const cSaldo = col(/saldo/)
  const cCat = col(/^categoria|^tipo$|^natureza/)
  if (cData < 0 || (cValor < 0 && cCred < 0 && cDeb < 0)) {
    return { formato: 'CSV', movimentos: [], saldoFinal: null, avisos: ['Não encontrei as colunas de data e valor neste CSV.'] }
  }

  const brutos: Omit<MovArquivo, 'idExterno'>[] = []
  let saldoFinal: number | null = null
  for (const l of linhas.slice(iCab + 1)) {
    const c = separarLinha(l, sep)
    const data = dataBR(c[cData] ?? '')
    if (!data) continue
    let valor: number | null = null
    if (cValor >= 0) valor = numeroBR(c[cValor] ?? '')
    if (valor == null || (cValor < 0)) {
      const cr = cCred >= 0 ? numeroBR(c[cCred] ?? '') : null
      const db = cDeb >= 0 ? numeroBR(c[cDeb] ?? '') : null
      if (cr != null || db != null) valor = Math.abs(cr ?? 0) - Math.abs(db ?? 0)
    }
    if (valor == null || valor === 0) continue
    // Coluna de tipo "D"/"C" ao lado do valor.
    const tipo = c.find((x) => /^(d|c|debito|credito)$/i.test(norm(x)))
    if (tipo && /^d/i.test(norm(tipo)) && valor > 0) valor = -valor
    const base = (cDesc >= 0 ? c[cDesc] : c.filter((_, i) => i !== cData && i !== cValor).join(' ')).trim() || 'Sem descrição'
    const categoria = cCat >= 0 && cCat !== cDesc ? (c[cCat] ?? '').trim() : ''
    const descricao = categoria && norm(categoria) !== norm(base) ? `${base} · ${categoria}` : base
    brutos.push({ data, valor, descricao })
    if (cSaldo >= 0) { const s = numeroBR(c[cSaldo] ?? ''); if (s != null) saldoFinal = s }
  }
  if (!brutos.length) avisos.push('Nenhuma movimentação reconhecida no CSV.')
  // Alguns bancos (ex.: iFood Pago) exportam tudo positivo: a direção vem só na descrição.
  if (brutos.length && brutos.every((m) => m.valor > 0)) {
    let viradas = 0
    for (const m of brutos) if (ehSaida(m.descricao)) { m.valor = -m.valor; viradas++ }
    avisos.push(`O arquivo traz todos os valores positivos; ${viradas} foram identificados como saída pela descrição (Pix enviado, taxa, pagamento…). Confira na lista.`)
  }
  return { formato: 'CSV', movimentos: comIds(brutos, 'csv'), saldoFinal, avisos }
}

export function lerArquivo(nome: string, texto: string): Leitura {
  if (/\.ofx$/i.test(nome) || /<OFX>|OFXHEADER/i.test(texto.slice(0, 2000))) return lerOfx(texto)
  return lerCsv(texto)
}
