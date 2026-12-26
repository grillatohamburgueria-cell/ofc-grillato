// Regras automáticas do extrato (tabela regras_extrato).
// Cada regra diz: "quando a descrição normalizada tiver PADRÃO (entrada/saída) → grupo · categoria".
// Quem aplica é o banco (fn_classificar_extrato); aqui o dono lista, edita, cria e apaga.
// As contas abaixo imitam a função do banco para mostrar quantos lançamentos cada regra pega.
import { supabase } from '../../lib/supabase'
import { must } from '../../lib/useAsync'
import { GRUPOS_DESPESA_EMPRESA, normalizar, normalizarPadrao } from './classificacao'

export type SentidoRegra = 'entrada' | 'saida' | 'ambos'

export type Regra = {
  id: string
  padrao: string
  sentido: SentidoRegra
  grupo: string
  categoria: string | null
}

export type LinhaR = {
  id: string
  data: string
  descricao: string | null
  /** Descrição já normalizada (calculada uma vez ao ler). */
  norm: string
  valor: number
  grupo: string | null
  categoria: string | null
  origem: string | null
  pessoal: boolean
  par: boolean
}

export const PADRAO_MINIMO = 3

/** A regra casa com a linha? Mesmo teste do banco: LIKE '%padrão%' e o sentido do valor. */
export function casa(r: Pick<Regra, 'padrao' | 'sentido'>, l: Pick<LinhaR, 'norm' | 'valor'>): boolean {
  if (!r.padrao || !l.norm.includes(r.padrao)) return false
  return r.sentido === 'ambos' || (r.sentido === 'entrada' && l.valor > 0) || (r.sentido === 'saida' && l.valor < 0)
}

/** O banco pode aplicar uma regra a esta linha? (não mexe no que você classificou à mão, nem em transferências) */
export function aplicavel(r: Pick<Regra, 'grupo'>, l: Pick<LinhaR, 'pessoal' | 'par' | 'origem' | 'valor'>): boolean {
  if (l.par) return false
  if (!l.pessoal) return l.origem === null || l.origem === 'auto' || l.origem === 'regra'
  return l.valor < 0 && (l.origem === null || l.origem === 'pessoal' || l.origem === 'regra') && GRUPOS_DESPESA_EMPRESA.includes(r.grupo)
}

/** Regra que o banco usaria nesta linha: entre as que casam, a de padrão mais longo. */
export function vencedora(l: LinhaR, regras: Regra[]): Regra | null {
  let melhor: Regra | null = null
  for (const r of regras) {
    if (!casa(r, l) || !aplicavel(r, l)) continue
    if (!melhor || r.padrao.length > melhor.padrao.length) melhor = r
  }
  return melhor
}

export type Alcance = { lancamentos: number; total: number; aMao: number }

/** Para cada regra: quantos lançamentos ela classifica (é a vencedora) e quantos você já classificou à mão. */
export function alcance(regras: Regra[], linhas: LinhaR[]): Map<string, Alcance> {
  const out = new Map<string, Alcance>(regras.map((r) => [r.id, { lancamentos: 0, total: 0, aMao: 0 }]))
  for (const l of linhas) {
    const v = vencedora(l, regras)
    if (v) { const a = out.get(v.id)!; a.lancamentos++; a.total += l.valor }
    if (l.origem === 'usuario') {
      for (const r of regras) if (casa(r, l)) out.get(r.id)!.aMao++
    }
  }
  return out
}

// Palavras de "como" o dinheiro andou, não de "quem". Saem do começo da sugestão de padrão.
const GENERICAS = [
  'PAGAMENTO', 'PAGTO', 'PGTO', 'PIX', 'TRANSFERENCIA', 'TRANSF', 'RECEBIMENTO', 'RECEBIDA', 'RECEBIDO',
  'ENVIADA', 'ENVIADO', 'PELO', 'PELA', 'EFETUADO', 'EFETUADA', 'CARTAO', 'DEBITO', 'CREDITO', 'COMPRA',
  'TED', 'DOC', 'QR', 'CODE', 'QRCODE', 'BOLETO', 'DE', 'DO', 'DA', 'EM', 'NO', 'NA', 'PARA', 'A', 'E',
]
const INICIO_GENERICO = new RegExp(`^(?:(?:${GENERICAS.join('|')})(?:\\s+|$))+`)
const SO_GENERICO = (s: string) => s.replace(/\|/g, ' ').trim().replace(INICIO_GENERICO, '').trim() === ''
/** Padrão só com palavras como PIX, PAGAMENTO, TRANSFERENCIA: pegaria quase tudo. */
export const padraoGenerico = (padrao: string) => SO_GENERICO(padrao)

/**
 * Sugere o padrão de uma regra a partir da descrição do extrato:
 * o último trecho entre "|" que diz quem é (sem PAGAMENTO PIX, TRANSFERENCIA, RECEBIMENTO…).
 * O resultado é sempre um pedaço da descrição normalizada, para a regra casar com ela.
 */
export function sugerirPadrao(descricao: string | null | undefined): string {
  const n = normalizar(descricao)
  const trechos = n.split('|').map((t) => t.trim()).filter(Boolean)
  for (let i = trechos.length - 1; i >= 0; i--) {
    if (SO_GENERICO(trechos[i])) continue
    const sem = trechos[i].replace(INICIO_GENERICO, '').trim()
    if (sem.length >= PADRAO_MINIMO) return sem
    return trechos[i]
  }
  return n
}

/** Agrupa as linhas sem grupo pelo padrão sugerido: o que mais vale a pena virar regra aparece primeiro. */
export type SemRegra = { padrao: string; sentido: 'entrada' | 'saida'; linhas: LinhaR[]; total: number; exemplo: string }
export function semClassificacao(linhas: LinhaR[]): SemRegra[] {
  const mapa = new Map<string, SemRegra>()
  for (const l of linhas) {
    if (l.grupo || l.par || l.pessoal || l.valor === 0) continue
    const sentido = l.valor > 0 ? 'entrada' : 'saida'
    const padrao = sugerirPadrao(l.descricao)
    const k = `${sentido}|${padrao}`
    let g = mapa.get(k)
    if (!g) { g = { padrao, sentido, linhas: [], total: 0, exemplo: l.descricao ?? '' }; mapa.set(k, g) }
    g.linhas.push(l)
    g.total += l.valor
  }
  return [...mapa.values()].sort((a, b) => b.linhas.length - a.linhas.length || Math.abs(b.total) - Math.abs(a.total))
}

/** Linhas que a regra apagada/alterada tinha classificado: voltam para "sem classificação" antes de reaplicar. */
export function classificadasPor(r: Regra, linhas: Pick<LinhaR, 'id' | 'norm' | 'valor' | 'origem' | 'grupo' | 'categoria'>[]): string[] {
  return linhas
    .filter((l) => l.origem === 'regra' && l.grupo === r.grupo && (l.categoria ?? null) === (r.categoria ?? null) && casa(r, l))
    .map((l) => l.id)
}

/** Texto do resultado do fn_classificar_extrato para o dono. */
export function resumoResultado(res: Record<string, number> | null | undefined, desfeitos = 0): string {
  const n = res?.regras ?? 0
  const partes = [`${n} lançamento${n === 1 ? '' : 's'} classificado${n === 1 ? '' : 's'} por regra`]
  if (desfeitos) partes.push(`${desfeitos} reavaliado${desfeitos === 1 ? '' : 's'} (tinham outra regra ou a regra antiga)`)
  if (res?.sugestoes) partes.push(`${res.sugestoes} com sugestão automática`)
  return partes.join(' · ') + '.'
}

// ---------- Banco ----------

export async function lerRegras(): Promise<Regra[]> {
  return must(await supabase.from('regras_extrato').select('id, padrao, sentido, grupo, categoria').order('grupo').order('padrao')) as Regra[]
}

export async function lerLinhas(): Promise<LinhaR[]> {
  const contas = must(await supabase.from('contas_bancarias').select('id, pessoal'))
  const pessoal = new Set(contas.filter((c) => c.pessoal).map((c) => c.id))
  const out: LinhaR[] = []
  for (let de = 0; de < 20000; de += 1000) {
    const lote = must(await supabase.from('extrato_bancario')
      .select('id, data, descricao, valor, grupo, categoria, origem_classificacao, conta_bancaria_id, par_id')
      .order('data', { ascending: false }).range(de, de + 999))
    for (const r of lote) {
      out.push({
        id: r.id, data: r.data, descricao: r.descricao, norm: normalizar(r.descricao), valor: Number(r.valor),
        grupo: r.grupo, categoria: r.categoria, origem: r.origem_classificacao,
        pessoal: !!r.conta_bancaria_id && pessoal.has(r.conta_bancaria_id), par: !!r.par_id,
      })
    }
    if (lote.length < 1000) break
  }
  return out
}

/**
 * Linhas classificadas por regra que a regra nova pega com outro grupo/categoria.
 * O banco só troca quando o grupo muda; sem isto, a categoria antiga ficaria.
 */
export function aRefazer(nova: Omit<Regra, 'id'>, linhas: Pick<LinhaR, 'id' | 'norm' | 'valor' | 'origem' | 'grupo' | 'categoria'>[]): string[] {
  return linhas
    .filter((l) => l.origem === 'regra' && casa(nova, l) && (l.grupo !== nova.grupo || (l.categoria ?? null) !== (nova.categoria ?? null)))
    .map((l) => l.id)
}

/** Devolve para "sem classificação" as linhas indicadas (só as que vieram de regra). Retorna quantas. */
async function desfazer(ids: string[]): Promise<number> {
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await supabase.from('extrato_bancario')
      .update({ grupo: null, categoria: null, origem_classificacao: null, confirmado: false })
      .eq('origem_classificacao', 'regra')
      .in('id', ids.slice(i, i + 200))
    if (error) throw new Error(error.message)
  }
  return ids.length
}

async function reaplicar(): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc('fn_classificar_extrato')
  if (error) throw new Error(error.message)
  return (data ?? {}) as Record<string, number>
}

function erroAmigavel(msg: string): Error {
  if (/duplicate key|unique/i.test(msg)) return new Error('Já existe uma regra com esse padrão e esse sentido. Edite a que já existe.')
  return new Error(msg)
}

/** Cria ou altera uma regra e reaplica tudo. Se alterou, o que a versão antiga classificou é refeito. */
export async function salvarRegra(nova: Omit<Regra, 'id'> & { id?: string }, antiga: Regra | null, linhas: LinhaR[]): Promise<string> {
  const padrao = normalizarPadrao(nova.padrao)
  if (padrao.length < PADRAO_MINIMO) throw new Error(`O padrão precisa de pelo menos ${PADRAO_MINIMO} letras.`)
  const reg = { padrao, sentido: nova.sentido, grupo: nova.grupo, categoria: nova.categoria?.trim() || null }
  const res = antiga
    ? await supabase.from('regras_extrato').update(reg).eq('id', antiga.id)
    : await supabase.from('regras_extrato').insert(reg)
  if (res.error) throw erroAmigavel(res.error.message)
  const ids = new Set(aRefazer(reg, linhas))
  if (antiga) for (const id of classificadasPor(antiga, linhas)) ids.add(id)
  const desfeitos = await desfazer([...ids])
  return resumoResultado(await reaplicar(), desfeitos)
}

export async function excluirRegra(r: Regra, linhas: LinhaR[]): Promise<string> {
  const { error } = await supabase.from('regras_extrato').delete().eq('id', r.id)
  if (error) throw new Error(error.message)
  const desfeitos = await desfazer(classificadasPor(r, linhas))
  return resumoResultado(await reaplicar(), desfeitos)
}

// ---------- Demonstração (dados inventados) ----------

export function demoRegras(): Regra[] {
  return [
    { id: 'd1', padrao: 'ATACADO CENTRAL', sentido: 'saida', grupo: 'insumos', categoria: 'Mercado/atacado' },
    { id: 'd2', padrao: 'ACOUGUE BOM CORTE', sentido: 'saida', grupo: 'insumos', categoria: 'Açougue' },
    { id: 'd3', padrao: 'ZE DAS EMBALAGENS', sentido: 'saida', grupo: 'embalagens', categoria: 'Fornecedor de embalagens' },
    { id: 'd4', padrao: 'FULANO MOTOBOY', sentido: 'saida', grupo: 'entregas', categoria: 'Motoboy (exemplo)' },
    { id: 'd5', padrao: 'IFOOD', sentido: 'entrada', grupo: 'receita_vendas', categoria: 'Repasse iFood' },
    { id: 'd6', padrao: 'ENERGIA EXEMPLO', sentido: 'saida', grupo: 'custo_fixo', categoria: 'Energia' },
    { id: 'd7', padrao: 'TARIFA', sentido: 'saida', grupo: 'tarifa', categoria: 'Tarifas bancárias' },
  ]
}

export function demoLinhas(hoje = new Date()): LinhaR[] {
  const dia = (n: number) => new Date(hoje.getTime() - n * 86400000).toISOString().slice(0, 10)
  const base: [string, number, string | null, string | null, string | null][] = [
    ['TRANSFERENCIA RECEBIDA|IFOOD AGENCIA DE RESTAURANTES', 1840, 'receita_vendas', 'Repasse iFood', 'regra'],
    ['TRANSFERENCIA RECEBIDA|IFOOD AGENCIA DE RESTAURANTES', 2120.5, 'receita_vendas', 'Repasse iFood', 'regra'],
    ['TRANSFERENCIA RECEBIDA|IFOOD AGENCIA DE RESTAURANTES', 1655, 'receita_vendas', 'Repasse iFood', 'regra'],
    ['CARTAO DEBITO|ATACADO CENTRAL 0042', -935.4, 'insumos', 'Mercado/atacado', 'regra'],
    ['CARTAO DEBITO|ATACADO CENTRAL 0042', -612.1, 'insumos', 'Mercado/atacado', 'regra'],
    ['PAGAMENTO PIX|ACOUGUE BOM CORTE LTDA', -780, 'insumos', 'Açougue', 'regra'],
    ['PAGAMENTO PIX|ZE DAS EMBALAGENS', -210, 'embalagens', 'Fornecedor de embalagens', 'regra'],
    ['PAGAMENTO PIX|FULANO MOTOBOY DA SILVA', -300, 'entregas', 'Motoboy (exemplo)', 'regra'],
    ['PAGAMENTO PIX|FULANO MOTOBOY DA SILVA', -320, 'entregas', 'Motoboy (exemplo)', 'usuario'],
    ['PAGAMENTO DE BOLETO|ENERGIA EXEMPLO SA', -410.3, 'custo_fixo', 'Energia', 'regra'],
    ['TARIFA PACOTE DE SERVICOS', -23.7, 'tarifa', 'Tarifas bancárias', 'regra'],
    ['PAGAMENTO PIX|BELTRANO AJUDANTE', -150, null, null, null],
    ['PAGAMENTO PIX|BELTRANO AJUDANTE', -150, null, null, null],
    ['PAGAMENTO PIX|BELTRANO AJUDANTE', -180, null, null, null],
    ['TRANSFERENCIA ENVIADA PELO PIX|DISTRIBUIDORA DE BEBIDAS EXEMPLO', -540, null, null, null],
    ['TRANSFERENCIA ENVIADA PELO PIX|DISTRIBUIDORA DE BEBIDAS EXEMPLO', -495, null, null, null],
    ['TRANSFERENCIA RECEBIDA|CICLANA CLIENTE', 86, null, null, null],
    ['PAGAMENTO PIX|GRAFICA EXEMPLO', -120, null, null, null],
  ]
  return base.map(([d, v, g, c, o], i) => ({
    id: `demo-${i}`, data: dia(2 + i * 3), descricao: d, norm: normalizar(d), valor: v,
    grupo: g, categoria: c, origem: o, pessoal: false, par: false,
  }))
}

/** Na demonstração, imita o banco: aplica as regras às linhas que podem mudar. */
export function aplicarDemo(regras: Regra[], linhas: LinhaR[], antiga?: Regra | null, nova?: Omit<Regra, 'id'>): LinhaR[] {
  const desfazerIds = new Set([...(antiga ? classificadasPor(antiga, linhas) : []), ...(nova ? aRefazer(nova, linhas) : [])])
  return linhas.map((l0) => {
    const l = desfazerIds.has(l0.id) ? { ...l0, grupo: null, categoria: null, origem: null } : l0
    const v = vencedora(l, regras)
    return v ? { ...l, grupo: v.grupo, categoria: v.categoria, origem: 'regra' } : l
  })
}
