// Classificação do extrato bancário (Open Finance).
// O banco sugere grupos sozinho (fn_classificar_extrato); aqui o dono confirma ou corrige,
// e cada confirmação vira uma regra que vale para as próximas movimentações.
import { supabase } from '../../lib/supabase'
import { must } from '../../lib/useAsync'

export type Sentido = 'entrada' | 'saida'

export type Grupo = {
  id: string
  nome: string
  dica: string
  sentido: Sentido | 'ambos'
  /** Grupo que o diagnóstico entende (Movimento.grupo). null = fica fora dos cálculos. */
  diag: string | null
  tom: 'ok' | 'red' | 'warn' | 'blue' | 'mute'
}

export const GRUPOS: Grupo[] = [
  { id: 'receita_vendas', nome: 'Vendas e repasses', dica: 'iFood, maquininha, Pix de cliente', sentido: 'entrada', diag: 'receita', tom: 'ok' },
  { id: 'aporte_socio', nome: 'Dinheiro do sócio', dica: 'Você ou família colocando dinheiro', sentido: 'entrada', diag: 'aporte', tom: 'blue' },
  { id: 'emprestimo_recebido', nome: 'Empréstimo recebido', dica: 'Crédito do banco ou de terceiros', sentido: 'entrada', diag: 'aporte', tom: 'warn' },
  { id: 'outras_entradas', nome: 'Outras entradas', dica: 'Reembolso, estorno, rendimento', sentido: 'entrada', diag: 'receita', tom: 'mute' },
  { id: 'insumos', nome: 'Insumos e mercadoria', dica: 'Mercado, atacado, açougue, fornecedor', sentido: 'saida', diag: 'custo_variavel', tom: 'warn' },
  { id: 'embalagens', nome: 'Embalagens e descartáveis', dica: 'Caixas, sacos, sachês', sentido: 'saida', diag: 'custo_variavel', tom: 'warn' },
  { id: 'entregas', nome: 'Entregas e motoboy', dica: 'Diárias de motoboy, frete', sentido: 'saida', diag: 'custo_variavel', tom: 'warn' },
  { id: 'folha', nome: 'Equipe', dica: 'Salário, diária, ajudante', sentido: 'saida', diag: 'custo_fixo', tom: 'warn' },
  { id: 'custo_fixo', nome: 'Custos fixos', dica: 'Aluguel, energia, internet, contador, gás', sentido: 'saida', diag: 'custo_fixo', tom: 'warn' },
  { id: 'marketing', nome: 'Marketing e anúncios', dica: 'Anúncios, impulsionamento', sentido: 'saida', diag: 'custo_variavel', tom: 'warn' },
  { id: 'divida', nome: 'Dívidas e parcelas', dica: 'Fatura de cartão, empréstimo, crediário', sentido: 'saida', diag: 'divida', tom: 'red' },
  { id: 'imposto', nome: 'Impostos', dica: 'DAS, Receita Federal, prefeitura', sentido: 'saida', diag: 'imposto', tom: 'warn' },
  { id: 'tarifa', nome: 'Tarifas bancárias', dica: 'Cesta, tarifa, IOF', sentido: 'saida', diag: 'taxa', tom: 'mute' },
  { id: 'equipamentos', nome: 'Equipamentos e manutenção', dica: 'Compra ou conserto de equipamento', sentido: 'saida', diag: 'custo_variavel', tom: 'warn' },
  { id: 'retirada_socio', nome: 'Retirada do sócio', dica: 'Dinheiro que saiu para você', sentido: 'saida', diag: 'retirada', tom: 'red' },
  { id: 'pessoal', nome: 'Gasto pessoal', dica: 'Roupa, restaurante, posto, pedágio', sentido: 'saida', diag: 'retirada', tom: 'red' },
  { id: 'transferencia_interna', nome: 'Entre contas da Grillato', dica: 'Não é gasto: só mudou de conta', sentido: 'ambos', diag: null, tom: 'mute' },
  { id: 'conta_pessoal', nome: 'Pessoal (não é da Grillato)', dica: 'Gasto ou entrada só sua', sentido: 'ambos', diag: null, tom: 'mute' },
]

/** Grupos que, pagos pela conta pessoal, contam como despesa da Grillato bancada pelo sócio. */
export const GRUPOS_DESPESA_EMPRESA = ['insumos', 'embalagens', 'entregas', 'folha', 'custo_fixo', 'marketing', 'divida', 'imposto', 'equipamentos']
export const GRUPO = Object.fromEntries(GRUPOS.map((g) => [g.id, g])) as Record<string, Grupo>

export type Linha = {
  id: string
  data: string
  descricao: string | null
  valor: number
  grupo: string | null
  origem_classificacao: 'auto' | 'regra' | 'usuario' | 'transferencia' | null
  confirmado: boolean
  categoria_pluggy: string | null
  conta: string | null
  /** Movimentação de conta marcada como pessoal do sócio. */
  pessoal: boolean
  /** Faz par com outra movimentação (transferência entre contas). */
  par: boolean
}

export type Item = {
  chave: string
  sentido: Sentido
  linhas: Linha[]
  total: number
  sugestao: string | null
  status: 'confirmado' | 'sugerido' | 'sem_grupo'
  exemplo: string
  ultima: string
}

// Letras que o unaccent do Postgres troca por outras (o NFD do JavaScript não decompõe estas).
const UNACCENT_EXTRA: Record<string, string> = {
  Æ: 'AE', æ: 'AE', Ø: 'O', ø: 'O', Œ: 'OE', œ: 'OE', Ð: 'D', ð: 'D', Đ: 'D', đ: 'D',
  Þ: 'TH', þ: 'TH', Ł: 'L', ł: 'L', ß: 'SS', ı: 'I', Ħ: 'H', ħ: 'H', Ŧ: 'T', ŧ: 'T',
}
const MANTEM = /[A-Z|& ]/
const ESPACO = /\s/

/**
 * Mesma normalização do banco (public.fn_norm_extrato), passo a passo:
 * trim(regexp_replace(regexp_replace(upper(unaccent(t)), '[0-9]+', ' ', 'g'), '[^A-Z|& ]+|\s+', ' ', 'g')).
 * O Postgres escolhe o trecho MAIS LONGO entre as duas alternativas (o JavaScript pegaria a primeira),
 * então a segunda troca é feita à mão. As regras_extrato guardam o padrão já normalizado assim.
 */
function semAcentoMaiusculo(t: string | null | undefined): string {
  return (t ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[ÆæØøŒœÐðĐđÞþŁłßıĦħŦŧ]/g, (c) => UNACCENT_EXTRA[c] ?? c)
    .toUpperCase()
    .replace(/[0-9]+/g, ' ')
}

export function normalizar(t: string | null | undefined): string {
  const base = semAcentoMaiusculo(t)
  let out = ''
  let i = 0
  while (i < base.length) {
    let a = i
    while (a < base.length && !MANTEM.test(base[a])) a++
    let b = i
    while (b < base.length && ESPACO.test(base[b])) b++
    const fim = Math.max(a, b)
    if (fim > i) { out += ' '; i = fim } else { out += base[i]; i++ }
  }
  return out.trim()
}

/**
 * Normaliza o padrão digitado de uma regra. Diferente de normalizar(), NÃO junta espaços seguidos:
 * a descrição normalizada pode ter vários espaços ("TED     FULANO") e o padrão tem de ser um pedaço dela.
 * Para um texto que já saiu de normalizar(), devolve o mesmo texto.
 */
export function normalizarPadrao(t: string | null | undefined): string {
  return semAcentoMaiusculo(t).replace(/[^A-Z|& ]/g, ' ').trim()
}

/** Agrupa pela contraparte: o trecho depois do último "|", primeiras 3 palavras. */
export function chaveDe(descricao: string | null): string {
  const n = normalizar(descricao)
  const parte = n.includes('|') ? n.slice(n.lastIndexOf('|') + 1).trim() : n
  return parte.split(/\s+/).slice(0, 3).join(' ') || n || 'SEM DESCRICAO'
}

export function agrupar(linhas: Linha[]): Item[] {
  const mapa = new Map<string, Item>()
  for (const l of linhas) {
    const sentido: Sentido = l.valor >= 0 ? 'entrada' : 'saida'
    const chave = chaveDe(l.descricao)
    const k = `${sentido}|${chave}`
    let it = mapa.get(k)
    if (!it) {
      it = { chave, sentido, linhas: [], total: 0, sugestao: null, status: 'sem_grupo', exemplo: l.descricao ?? '', ultima: l.data }
      mapa.set(k, it)
    }
    it.linhas.push(l)
    it.total += l.valor
    if (l.data > it.ultima) { it.ultima = l.data; it.exemplo = l.descricao ?? it.exemplo }
  }
  for (const it of mapa.values()) {
    const confirmadas = it.linhas.filter((l) => l.confirmado)
    const contagem = new Map<string, number>()
    for (const l of it.linhas) if (l.grupo) contagem.set(l.grupo, (contagem.get(l.grupo) ?? 0) + 1)
    it.sugestao = [...contagem.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
    it.status = confirmadas.length === it.linhas.length ? 'confirmado' : it.sugestao ? 'sugerido' : 'sem_grupo'
  }
  return [...mapa.values()].sort((a, b) => Math.abs(b.total) - Math.abs(a.total))
}

export async function lerExtrato(): Promise<Linha[]> {
  const contas = must(await supabase.from('contas_bancarias').select('id, nome, pessoal'))
  const nome = new Map(contas.map((c) => [c.id, c.nome]))
  const pessoal = new Set(contas.filter((c) => c.pessoal).map((c) => c.id))
  const out: Linha[] = []
  for (let de = 0; de < 20000; de += 1000) {
    const lote = must(await supabase.from('extrato_bancario')
      .select('id, data, descricao, valor, grupo, origem_classificacao, confirmado, categoria_pluggy, conta_bancaria_id, par_id')
      .order('data', { ascending: false }).range(de, de + 999))
    for (const r of lote) {
      const { par_id, conta_bancaria_id, ...resto } = r
      out.push({
        ...resto, valor: Number(r.valor), conta: conta_bancaria_id ? nome.get(conta_bancaria_id) ?? null : null,
        pessoal: !!conta_bancaria_id && pessoal.has(conta_bancaria_id), par: !!par_id,
      } as Linha)
    }
    if (lote.length < 1000) break
  }
  return out
}

/** Classifica as linhas do item e, se pedido, guarda a regra para as próximas. */
export async function classificar(item: Item, grupo: string, lembrar: boolean) {
  const g = GRUPO[grupo]
  const ids = item.linhas.map((l) => l.id)
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await supabase.from('extrato_bancario')
      .update({ grupo, categoria: g?.nome ?? grupo, origem_classificacao: 'usuario', confirmado: true })
      .in('id', ids.slice(i, i + 200))
    if (error) throw new Error(error.message)
  }
  if (lembrar && item.chave.length >= 4 && grupo !== 'transferencia_interna' && grupo !== 'conta_pessoal') {
    const { error } = await supabase.from('regras_extrato')
      .upsert({ padrao: item.chave, sentido: item.sentido, grupo, categoria: g?.nome ?? grupo }, { onConflict: 'padrao,sentido' })
    if (error) throw new Error(error.message)
    await supabase.rpc('fn_classificar_extrato')
  }
}
