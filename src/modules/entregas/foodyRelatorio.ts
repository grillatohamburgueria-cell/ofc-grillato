// "Relatório detalhado" de entregas do Foody Delivery (.xls antigo, BIFF/OLE2).
// Tudo aqui é função pura (sem banco, sem rede), testada em foodyRelatorio.test.ts.
// A leitura do arquivo no aparelho fica em lerFoodyXls.ts (import dinâmico da lib `xlsx`).
//
// PRIVACIDADE: endereço, complemento, telefone, e-mail, nome do cliente, detalhes do pedido e
// observações NUNCA saem do aparelho — este módulo nem lê essas colunas. Guarda só o que a loja
// precisa para pagar e conferir as entregas.

import { round2 } from './regras'

/** Cabeçalho exato do relatório (linha 1), na ordem em que o Foody exporta. */
export const COLUNAS = [
  'N Pedido', 'Endereço', 'Complemento', 'Data e hora', 'Situação', 'Distância em raio (km)',
  'Distância em rota (km)', 'Entregador', 'Taxa do entregador', 'Tabela utilizada na Taxa do entregador',
  'Data e horario (pronto)', 'Data e horario (despachado)', 'Data e horario (aceito)', 'Data e horario (coletado)',
  'Data da chegada para entrega', 'Data e horario (entregue)', 'Data e horario (finalizado)',
  'Data e horario (rejeitado)', 'Data e horario (cancelado)', 'Forma de despacho', 'Telefone do cliente',
  'Email do cliente', 'Nome do cliente', 'Forma de pagamento', 'Taxa de entrega', 'Tabela utilizada na Taxa de entrega',
  'Valor total do pedido', 'Detalhes do pedido', 'Observações', 'Razão da rejeição', 'Justificativa da rejeição',
  'Razão do cancelamento', 'Justificativa do cancelamento', 'Origem', 'Tipo do pedido', 'Tipo', 'Prazo de entrega',
  'Data e horário (em preparo)',
] as const

/** Sem estas colunas o arquivo não é o relatório certo. */
export const ESSENCIAIS = ['N Pedido', 'Data e hora', 'Situação', 'Entregador', 'Taxa do entregador', 'Taxa de entrega'] as const

/** Uma linha do relatório, já limpa. Só o que a loja guarda. */
export type ItemFoody = {
  numeroPedido: string | null
  data: string | null          // YYYY-MM-DD (fuso São Paulo) da "Data e hora"
  dataHoraIso: string | null   // ISO com fuso -03:00
  situacao: string
  km: number | null            // rota; se vazia, raio
  entregador: string | null
  taxaEntregador: number | null // valor_pago (o que o entregador recebeu)
  taxaCliente: number | null    // taxa_cobrada (o que o cliente pagou na entrega)
  valorPedido: number | null    // só para conferência na prévia; não é gravado
  entregueEmIso: string | null
  canal: string | null
}

export type LeituraFoody =
  | { ok: true; itens: ItemFoody[]; periodoInicio: string; periodoFim: string; ignoradas: number; duplicadas: number; avisos: string[] }
  | { ok: false; erro: string }

// ───────────── Leitura de valores ─────────────

/** minúsculo, sem acento, espaços simples (igual a fn_foody_norm no banco). */
export const normalizar = (s: unknown) =>
  String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ')

const texto = (v: unknown): string | null => {
  if (v == null) return null
  const s = String(v).trim()
  return s === '' ? null : s
}

/** 12.5, "12,50", "1.234,56", "R$ 8,00" → número. Vazio → null. */
export function numero(v: unknown): number | null {
  if (v == null || v === '') return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  let s = String(v).trim().replace(/[R$\s]/g, '')
  if (!s) return null
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * "18/12/2026 19:30:48" (fuso de São Paulo, UTC-3) → ISO "2026-12-18T19:30:48-03:00".
 * Também aceita Date (célula de data real do Excel) e "2026-12-18 19:30:48".
 * null quando não dá para ler.
 */
export function dataHoraFoody(v: unknown): string | null {
  if (v == null || v === '') return null
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null
    // Célula de data real: o SheetJS entrega os campos em UTC; usamos a parede como São Paulo.
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}T${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}:${pad(v.getUTCSeconds())}-03:00`
  }
  const s = String(v).trim()
  let m = /^(\d{2})\/(\d{2})\/(\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(s)
  if (m) return `${m[3]}-${m[2]}-${m[1]}T${m[4] ?? '00'}:${m[5] ?? '00'}:${m[6] ?? '00'}-03:00`
  m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(s)
  if (m) return `${m[1]}-${m[2]}-${m[3]}T${m[4] ?? '00'}:${m[5] ?? '00'}:${m[6] ?? '00'}-03:00`
  return null
}

/** Só o dia (YYYY-MM-DD) de uma "Data e hora" do relatório, no fuso de São Paulo. */
export function diaFoody(v: unknown): string | null {
  const iso = dataHoraFoody(v)
  return iso ? iso.slice(0, 10) : null
}

/** Origem do Foody → canal do sistema (ifood / anotaai / outro). */
export function canalDe(origem: unknown): string {
  const o = normalizar(origem)
  if (o.includes('ifood')) return 'ifood'
  if (o.includes('anota')) return 'anotaai'
  if (o.includes('whats')) return 'whatsapp'
  return 'outro'
}

// ───────────── Leitura do arquivo ─────────────

/**
 * Recebe as linhas da planilha (a primeira com o cabeçalho) e devolve os itens limpos.
 * Recusa arquivo sem as colunas do "Relatório detalhado". Descobre o período pelas datas.
 * Dentro do mesmo arquivo, número de pedido repetido fica com a última linha (dedupe).
 */
export function lerRelatorioFoody(planilha: unknown[][]): LeituraFoody {
  const iCab = planilha.slice(0, 10).findIndex(
    (r) => Array.isArray(r) && r.some((c) => normalizar(c) === normalizar('N Pedido')) && r.some((c) => normalizar(c) === normalizar('Entregador')),
  )
  if (iCab < 0) {
    return { ok: false, erro: 'Este arquivo não é o "Relatório detalhado" do Foody: não achei as colunas "N Pedido" e "Entregador". No Foody, baixe o Relatório detalhado de entregas e envie o arquivo aqui.' }
  }
  const cab = planilha[iCab].map((c) => normalizar(c))
  const faltam = ESSENCIAIS.filter((c) => !cab.includes(normalizar(c)))
  if (faltam.length) {
    return { ok: false, erro: `Este arquivo não parece o "Relatório detalhado" do Foody. Faltam as colunas: ${faltam.join(', ')}. Baixe o relatório de novo no Foody.` }
  }
  const idx = (nome: string) => cab.indexOf(normalizar(nome))
  const col = (r: unknown[], nome: string) => { const i = idx(nome); return i < 0 ? null : r[i] }

  const iRaio = idx('Distância em raio (km)')
  const iRota = idx('Distância em rota (km)')

  const porNumero = new Map<string, ItemFoody>()
  let ignoradas = 0
  let duplicadas = 0
  let periodoInicio: string | null = null
  let periodoFim: string | null = null
  const avisos: string[] = []

  for (const r of planilha.slice(iCab + 1)) {
    if (!Array.isArray(r) || r.every((c) => c == null || c === '')) continue
    const situacao = texto(col(r, 'Situação')) ?? ''
    const sit = normalizar(situacao)
    const numeroPedido = texto(col(r, 'N Pedido'))
    const dataHoraIso = dataHoraFoody(col(r, 'Data e hora'))
    const data = dataHoraIso ? dataHoraIso.slice(0, 10) : null
    const rota = iRota < 0 ? null : numero(r[iRota])
    const raio = iRaio < 0 ? null : numero(r[iRaio])
    const item: ItemFoody = {
      numeroPedido,
      data,
      dataHoraIso,
      situacao,
      km: rota != null && rota > 0 ? rota : raio,
      entregador: texto(col(r, 'Entregador')),
      taxaEntregador: numero(col(r, 'Taxa do entregador')),
      taxaCliente: numero(col(r, 'Taxa de entrega')),
      valorPedido: numero(col(r, 'Valor total do pedido')),
      entregueEmIso: dataHoraFoody(col(r, 'Data e horario (entregue)')),
      canal: canalDe(col(r, 'Origem')),
    }

    // Só Finalizado/Entregue viram entrega; o resto (cancelada/rejeitada/em andamento) é ignorado.
    if (sit !== 'finalizado' && sit !== 'entregue') { ignoradas++; continue }
    if (!numeroPedido || !data) { ignoradas++; continue }

    if (periodoInicio == null || data < periodoInicio) periodoInicio = data
    if (periodoFim == null || data > periodoFim) periodoFim = data

    if (porNumero.has(numeroPedido)) duplicadas++
    porNumero.set(numeroPedido, item)
  }

  const itens = [...porNumero.values()].sort((a, b) => (a.dataHoraIso ?? '').localeCompare(b.dataHoraIso ?? ''))
  if (!itens.length) {
    return { ok: false, erro: 'O arquivo tem o cabeçalho certo, mas nenhuma entrega finalizada. Confira se escolheu um período com entregas antes de baixar.' }
  }
  if (duplicadas) avisos.push(`${duplicadas} pedido(s) apareciam repetidos no arquivo; ficou a última linha de cada.`)
  if (ignoradas) avisos.push(`${ignoradas} linha(s) de pedidos cancelados, rejeitados ou sem número foram ignoradas.`)

  return { ok: true, itens, periodoInicio: periodoInicio!, periodoFim: periodoFim!, ignoradas, duplicadas, avisos }
}

// ───────────── Resumo por dia e por entregador ─────────────

export type ResumoLinha = {
  data: string
  entregador: string
  nEntregas: number
  taxaCliente: number     // soma do que o cliente pagou
  taxaEntregador: number  // soma do que o entregador recebeu
  lojaFica: number        // taxaCliente − taxaEntregador
  kmTotal: number
}

const nomeEntregador = (e: ItemFoody) => e.entregador?.trim() || 'Sem entregador'

/** Agrupa por (data, entregador). loja_fica = taxa do cliente − taxa do entregador. */
export function resumirPorDiaEntregador(itens: ItemFoody[]): ResumoLinha[] {
  const grupos = new Map<string, ResumoLinha>()
  for (const e of itens) {
    if (!e.data) continue
    const nome = nomeEntregador(e)
    const k = `${e.data}|${normalizar(nome)}`
    const g = grupos.get(k) ?? { data: e.data, entregador: nome, nEntregas: 0, taxaCliente: 0, taxaEntregador: 0, lojaFica: 0, kmTotal: 0 }
    g.nEntregas++
    g.taxaCliente = round2(g.taxaCliente + (e.taxaCliente ?? 0))
    g.taxaEntregador = round2(g.taxaEntregador + (e.taxaEntregador ?? 0))
    g.kmTotal = round2(g.kmTotal + (e.km ?? 0))
    g.lojaFica = round2(g.taxaCliente - g.taxaEntregador)
    grupos.set(k, g)
  }
  return [...grupos.values()].sort((a, b) => a.data.localeCompare(b.data) || a.entregador.localeCompare(b.entregador))
}

export type TotaisResumo = {
  nEntregas: number
  taxaCliente: number
  taxaEntregador: number
  lojaFica: number
  kmTotal: number
}

export function totaisDe(linhas: ResumoLinha[]): TotaisResumo {
  const t = linhas.reduce(
    (s, l) => ({
      nEntregas: s.nEntregas + l.nEntregas,
      taxaCliente: s.taxaCliente + l.taxaCliente,
      taxaEntregador: s.taxaEntregador + l.taxaEntregador,
      kmTotal: s.kmTotal + l.kmTotal,
    }),
    { nEntregas: 0, taxaCliente: 0, taxaEntregador: 0, kmTotal: 0 },
  )
  return {
    nEntregas: t.nEntregas,
    taxaCliente: round2(t.taxaCliente),
    taxaEntregador: round2(t.taxaEntregador),
    lojaFica: round2(t.taxaCliente - t.taxaEntregador),
    kmTotal: round2(t.kmTotal),
  }
}

// ───────────── Combustível (custo por km) ─────────────

export type Combustivel = { precoLitro: number; kmPorLitro: number }
export const COMBUSTIVEL_PADRAO: Combustivel = { precoLitro: 6.52, kmPorLitro: 35 }

/** custo por km = preço do litro ÷ km por litro. 0 quando km/l inválido. */
export const custoPorKm = (c: Combustivel) => (c.kmPorLitro > 0 ? c.precoLitro / c.kmPorLitro : 0)
export const combustivelEstimado = (km: number, c: Combustivel) => round2(km * custoPorKm(c))

/** Lê a config vinda do banco (jsonb), caindo no padrão quando falta ou está errada. */
export function lerCombustivel(v: unknown): Combustivel {
  const o = (v ?? {}) as Record<string, unknown>
  const preco = numero(o.preco_litro)
  const kml = numero(o.km_por_litro)
  return {
    precoLitro: preco != null && preco > 0 ? preco : COMBUSTIVEL_PADRAO.precoLitro,
    kmPorLitro: kml != null && kml > 0 ? kml : COMBUSTIVEL_PADRAO.kmPorLitro,
  }
}

/** Formato enviado para a função fn_entregas_importar_foody (só campos permitidos). */
export type ItemImport = {
  numero_pedido: string | null
  data: string | null
  situacao: string
  km: number | null
  entregador: string | null
  taxa_entregador: number | null
  taxa_cliente: number | null
  entregue_em: string | null
  canal: string | null
}

/** Itens já limpos → jsonb que a função fn_entregas_importar_foody recebe. */
export function paraImportar(itens: ItemFoody[]): ItemImport[] {
  return itens.map((e) => ({
    numero_pedido: e.numeroPedido,
    data: e.data,
    situacao: e.situacao,
    km: e.km,
    entregador: e.entregador,
    taxa_entregador: e.taxaEntregador,
    taxa_cliente: e.taxaCliente,
    entregue_em: e.entregueEmIso,
    canal: e.canal,
  }))
}
