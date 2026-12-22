// Histórico de mudanças: transforma os registros da trilha (auditoria_acesso) em frases
// em português e em listas "antes → depois". Tudo aqui é função pura (testada).
import { dateBR, money } from '../../lib/format'

/** Um registro de public.auditoria_acesso (colunas usadas pela tela). */
export type Evento = {
  id: number
  criado_em: string
  ator: string | null
  ator_papel: string | null
  ator_email: string | null
  ator_nome: string | null
  origem: string
  acao: string
  alvo: string | null
  alvo_id: string | null
  qtd: number | null
  detalhe: Detalhe | null
}
export type Mudanca = { de: unknown; para: unknown }
export type Detalhe = {
  linha?: Record<string, unknown>
  mudou?: Record<string, Mudanca>
  ref?: Record<string, unknown>
  lote?: boolean
  ids?: string[]
  amostra?: { id: string; linha?: Record<string, unknown>; mudou?: Record<string, Mudanca>; ref?: Record<string, unknown> }[]
  campos?: string[]
  linhas?: Record<string, unknown>[]
  qtd?: number
  tx?: string
  rota?: string | null
  automatico?: boolean
  [k: string]: unknown
}

// ------------------------------------------------------------------ nomes amigáveis
type Gen = 'f' | 'm'
type Coisa = { um: string; varios: string; g: Gen; area: string }

export const AREAS = [
  'Contas e boletos', 'Banco e extrato', 'Equipe', 'Plano e custos fixos', 'Cardápio e fichas', 'Estoque e compras', 'Fechamentos', 'Acessos e segurança',
] as const
export type Area = (typeof AREAS)[number]

export const TABELAS: Record<string, Coisa> = {
  contas_a_pagar: { um: 'conta a pagar', varios: 'contas a pagar', g: 'f', area: 'Contas e boletos' },
  contas_a_receber: { um: 'conta a receber', varios: 'contas a receber', g: 'f', area: 'Contas e boletos' },
  lancamentos: { um: 'lançamento', varios: 'lançamentos', g: 'm', area: 'Contas e boletos' },
  categorias_financeiras: { um: 'categoria financeira', varios: 'categorias financeiras', g: 'f', area: 'Contas e boletos' },
  extrato_bancario: { um: 'lançamento do extrato', varios: 'lançamentos do extrato', g: 'm', area: 'Banco e extrato' },
  regras_extrato: { um: 'regra de classificação do extrato', varios: 'regras de classificação do extrato', g: 'f', area: 'Banco e extrato' },
  contas_bancarias: { um: 'conta bancária', varios: 'contas bancárias', g: 'f', area: 'Banco e extrato' },
  colaboradores: { um: 'colaborador', varios: 'colaboradores', g: 'm', area: 'Equipe' },
  escala: { um: 'turno da escala', varios: 'turnos da escala', g: 'm', area: 'Equipe' },
  pagamentos_equipe: { um: 'pagamento da equipe', varios: 'pagamentos da equipe', g: 'm', area: 'Equipe' },
  plano_custos_fixos: { um: 'custo fixo do plano', varios: 'custos fixos do plano', g: 'm', area: 'Plano e custos fixos' },
  plano_premissas: { um: 'premissa do plano', varios: 'premissas do plano', g: 'f', area: 'Plano e custos fixos' },
  plano_alavancas: { um: 'alavanca do plano', varios: 'alavancas do plano', g: 'f', area: 'Plano e custos fixos' },
  custos_fixos: { um: 'custo fixo', varios: 'custos fixos', g: 'm', area: 'Plano e custos fixos' },
  custos_pedido: { um: 'custo por pedido', varios: 'custos por pedido', g: 'm', area: 'Plano e custos fixos' },
  produtos: { um: 'produto', varios: 'produtos', g: 'm', area: 'Cardápio e fichas' },
  fichas_tecnicas: { um: 'item de ficha técnica', varios: 'itens de ficha técnica', g: 'm', area: 'Cardápio e fichas' },
  recipe_versions: { um: 'versão de ficha técnica', varios: 'versões de ficha técnica', g: 'f', area: 'Cardápio e fichas' },
  insumos: { um: 'insumo', varios: 'insumos', g: 'm', area: 'Estoque e compras' },
  movimentacoes_estoque: { um: 'movimento de estoque', varios: 'movimentos de estoque', g: 'm', area: 'Estoque e compras' },
  fornecedores: { um: 'fornecedor', varios: 'fornecedores', g: 'm', area: 'Estoque e compras' },
  nf_entrada: { um: 'nota fiscal de entrada', varios: 'notas fiscais de entrada', g: 'f', area: 'Estoque e compras' },
  notas_fiscais: { um: 'nota fiscal', varios: 'notas fiscais', g: 'f', area: 'Estoque e compras' },
  depara_nf_insumo: { um: 'vínculo nota → insumo', varios: 'vínculos nota → insumo', g: 'm', area: 'Estoque e compras' },
  inventario_sessoes: { um: 'inventário', varios: 'inventários', g: 'm', area: 'Estoque e compras' },
  fechamentos_diarios: { um: 'fechamento do dia', varios: 'fechamentos do dia', g: 'm', area: 'Fechamentos' },
  periodos_mensais: { um: 'fechamento do mês', varios: 'fechamentos do mês', g: 'm', area: 'Fechamentos' },
  ativos_fixos: { um: 'bem (ativo fixo)', varios: 'bens (ativos fixos)', g: 'm', area: 'Fechamentos' },
  clientes: { um: 'cliente', varios: 'clientes', g: 'm', area: 'Contas e boletos' },
  pedidos: { um: 'pedido', varios: 'pedidos', g: 'm', area: 'Contas e boletos' },
  configuracoes: { um: 'configuração', varios: 'configurações', g: 'f', area: 'Acessos e segurança' },
  'auth.users': { um: 'usuário', varios: 'usuários', g: 'm', area: 'Acessos e segurança' },
}

export function coisa(tabela: string | null): Coisa {
  return (tabela && TABELAS[tabela]) || { um: 'registro', varios: 'registros', g: 'm', area: 'Acessos e segurança' }
}
export const areaDe = (tabela: string | null): Area => coisa(tabela).area as Area
export const tabelasDaArea = (a: Area) => Object.keys(TABELAS).filter((t) => TABELAS[t].area === a)

const CAMPOS: Record<string, string> = {
  descricao: 'descrição', valor: 'valor', data_vencimento: 'vencimento', data_pagamento: 'data de pagamento', data_emissao: 'emissão',
  data_recebimento: 'data de recebimento', data_competencia: 'mês de referência', status: 'situação', categoria: 'categoria',
  categoria_id: 'categoria', grupo: 'grupo', observacoes: 'observações', observacao: 'observação', conta_bancaria_id: 'conta usada',
  forma_pagamento: 'forma de pagamento', forma_recebimento: 'forma de recebimento', fornecedor_id: 'fornecedor', fornecedor: 'fornecedor',
  linha_digitavel: 'linha digitável', origem: 'origem', extrato_id: 'lançamento do extrato', pago_automaticamente: 'baixa automática',
  plano_custo_id: 'custo fixo do plano', colaborador_id: 'colaborador', ref_externa: 'referência externa', nome: 'nome',
  preco_venda: 'preço de venda', preco_direto: 'preço no app próprio', preco_ifood: 'preço no iFood', acao_preco: 'ação de preço',
  custo_unitario: 'custo', estoque_minimo: 'estoque mínimo', estoque_atual: 'estoque', unidade_compra: 'unidade de compra',
  unidade_uso: 'unidade de uso', fator_conversao: 'fator de conversão', ativo: 'ativo', funcao: 'função', vinculo: 'vínculo',
  valor_diaria: 'diária', salario_mensal: 'salário mensal', dia_pagamento: 'dia de pagamento', dia_semana_pagamento: 'dia da semana do pagamento', pagamento_frequencia: 'frequência de pagamento',
  chave_pix: 'chave Pix', telefone: 'telefone', cor: 'cor', data: 'data', turno: 'turno', hora_inicio: 'início', hora_fim: 'fim',
  periodo_ini: 'início do período', periodo_fim: 'fim do período', data_prevista: 'data prevista', conta_a_pagar_id: 'conta a pagar',
  padrao: 'texto procurado', sentido: 'entrada/saída', confirmado: 'confirmado', origem_classificacao: 'como foi classificado',
  par_id: 'transferência ligada', dia_vencimento: 'dia do vencimento', motivo: 'motivo', prioridade: 'prioridade', risco_atraso: 'risco de atraso',
  quantidade: 'quantidade', insumo_id: 'insumo', produto_id: 'produto', produto_componente_id: 'produto componente', tipo: 'tipo',
  saldo_apos: 'saldo depois', referencia_tipo: 'motivo do movimento', rotulo: 'rótulo', saldo_inicial: 'saldo inicial', banco: 'banco',
  agencia: 'agência', numero: 'número', pessoal: 'conta pessoal', numero_nf: 'número da nota', valor_total: 'valor total',
  como_fazer: 'como fazer', recorrencia: 'recorrência', vigencia_inicio: 'início da vigência', vigencia_fim: 'fim da vigência',
  modo_preparo: 'modo de preparo', ordem: 'ordem', numero_versao: 'versão', justificativa: 'justificativa', cnpj: 'CNPJ', email: 'e-mail',
  contato: 'contato', endereco: 'endereço', descricao_xml: 'descrição na nota', fator_conversao_nf: 'fator da nota',
}
export function nomeCampo(c: string): string {
  return CAMPOS[c] ?? c.replace(/_id$/, '').replace(/_/g, ' ')
}

const STATUS: Record<string, string> = {
  aberto: 'em aberto', pago: 'pago', atrasado: 'atrasado', cancelado: 'cancelado', recebido: 'recebido', previsto: 'previsto',
  confirmado: 'confirmado', pendente: 'pendente', aberta: 'aberta', confirmada: 'confirmada',
}
const DINHEIRO = /^(valor|preco_|custo_|saldo|salario|valor_)/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Valor de um campo do jeito que se lê ("R$ 364,68", "20/12/2026", "sim"). */
export function valorTexto(campo: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return '(vazio)'
  if (v === '(oculto)') return '(oculto por privacidade)'
  if (typeof v === 'boolean') return v ? 'sim' : 'não'
  if (typeof v === 'number' || (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) && DINHEIRO.test(campo))) {
    const n = Number(v)
    if (DINHEIRO.test(campo)) return money(n)
    return String(n).replace('.', ',')
  }
  if (typeof v === 'string') {
    if (UUID.test(v)) return '(outro registro)'
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return dateBR(v)
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) return `${dateBR(v)} ${v.slice(11, 16)}`
    if (campo === 'status' && STATUS[v]) return STATUS[v]
    return v.length > 140 ? `${v.slice(0, 140)}…` : v
  }
  return JSON.stringify(v)
}

// ------------------------------------------------------------------ quem
const ROTINAS: Record<string, string> = {
  contas_diario: 'A rotina automática das contas',
  pluggy_sync_diario: 'A sincronização do banco',
  grillato_fechar_mes: 'O fechamento automático do mês',
  sync_dfe_hourly: 'A busca automática de notas fiscais',
  seguranca_limpeza: 'A limpeza automática',
}
const ROTAS: [RegExp, string][] = [
  [/fn_registrar_boleto_dda|dda/i, 'A leitura de boletos do e-mail'],
  [/fn_gerar_contas_fixas/i, 'A geração de contas fixas'],
  [/fn_baixar_contas_pelo_extrato/i, 'A baixa automática pelo extrato'],
  [/fn_classificar_extrato/i, 'A classificação automática do extrato'],
  [/pluggy/i, 'A sincronização do banco'],
  [/anotaai/i, 'A importação do Anota Aí'],
]

/** "Rodrigo" a partir do nome ou do e-mail (rodrigo.silva@... → Rodrigo). */
export function primeiroNome(nome: string | null, email: string | null): string | null {
  const base = (nome || (email ? email.split('@')[0] : '') || '').trim()
  if (!base) return null
  const p = base.split(/[\s._-]+/).filter(Boolean)[0] ?? base
  return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()
}

/** Quem fez, como sujeito da frase. */
export function quem(e: Pick<Evento, 'ator' | 'ator_nome' | 'ator_email' | 'ator_papel' | 'origem' | 'detalhe'>): string {
  const n = primeiroNome(e.ator_nome, e.ator_email)
  if (n) return n
  if (e.ator) return 'Um usuário do sistema'
  const o = e.origem ?? ''
  if (o.startsWith('rotina')) {
    const job = o.split(':')[1]
    return (job && ROTINAS[job]) || 'A rotina automática'
  }
  const rota = e.detalhe?.rota ?? ''
  if (rota) for (const [re, t] of ROTAS) if (re.test(rota)) return t
  if (o === 'importacao_anotaai') return 'A importação do Anota Aí'
  if (o === 'sincronizacao_banco') return 'A sincronização do banco'
  if (o.startsWith('servidor:')) return `O sistema (${o.slice(9)})`
  if (o === 'servidor' || o === 'edge') return 'O sistema'
  if (o === 'sql_direto') return 'Uma alteração direta no banco'
  if (o === 'auth') return 'O login'
  return 'O sistema'
}

/** Rótulo curto da origem (para o selo ao lado da frase). */
export function origemTexto(origem: string): string {
  if (origem === 'app') return 'pelo app'
  if (origem.startsWith('rotina')) return 'rotina automática'
  if (origem === 'importacao_anotaai') return 'importação Anota Aí'
  if (origem === 'sincronizacao_banco') return 'sincronização do banco'
  if (origem === 'servidor' || origem === 'edge' || origem.startsWith('servidor:')) return 'servidor'
  if (origem === 'sql_direto') return 'direto no banco'
  if (origem === 'auth') return 'login'
  return origem
}

// ------------------------------------------------------------------ o quê
const artigo = (g: Gen) => (g === 'f' ? 'a' : 'o')
const de = (g: Gen) => (g === 'f' ? 'da' : 'do')

/** Nome do item: "boleto “Laticínios Serra” (R$ 364,68)". */
export function nomeItem(tabela: string | null, ref: Record<string, unknown> = {}): { texto: string; g: Gen } {
  const c = coisa(tabela)
  let tipo = c.um
  let g = c.g
  if (tabela === 'contas_a_pagar' && typeof ref.forma_pagamento === 'string' && /boleto/i.test(ref.forma_pagamento)) { tipo = 'boleto'; g = 'm' }
  const s = (k: string) => (typeof ref[k] === 'string' && (ref[k] as string).trim() ? (ref[k] as string).trim() : null)
  let titulo = s('nome') ?? s('descricao') ?? s('rotulo') ?? s('padrao') ?? s('numero_nf') ?? s('chave')
  if (tabela === 'escala' || tabela === 'pagamentos_equipe') titulo = s('colaborador') ?? titulo
  if (tabela === 'movimentacoes_estoque' || tabela === 'depara_nf_insumo') titulo = s('insumo') ?? titulo
  if (tabela === 'fichas_tecnicas') titulo = [s('produto'), s('insumo')].filter(Boolean).join(' → ') || titulo
  if (tabela === 'recipe_versions') titulo = [s('produto'), ref.numero_versao != null ? `versão ${ref.numero_versao}` : null].filter(Boolean).join(', ') || titulo
  if (tabela === 'periodos_mensais' && s('competencia')) titulo = s('competencia')!.slice(5, 7) + '/' + s('competencia')!.slice(0, 4)
  const extras: string[] = []
  const v = ref.valor ?? ref.valor_total
  if (v != null && v !== '' && !Number.isNaN(Number(v))) extras.push(money(Number(v)))
  if ((tabela === 'escala' || tabela === 'extrato_bancario') && s('data')) extras.push(dateBR(s('data')))
  if (tabela === 'movimentacoes_estoque' && ref.quantidade != null) extras.push(`qtd ${String(ref.quantidade).replace('.', ',')}`)
  const partes = [tipo, titulo ? `“${titulo}”` : null, extras.length ? `(${extras.join(', ')})` : null].filter(Boolean)
  return { texto: partes.join(' '), g }
}

function listaPt(xs: string[]): string {
  if (xs.length <= 1) return xs[0] ?? ''
  return `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`
}

/** Frase de uma alteração de uma linha, com casos especiais (pagou, cancelou, desfez). */
function fraseAlteracao(sujeito: string, tabela: string | null, ref: Record<string, unknown>, mudou: Record<string, Mudanca>): string {
  const item = nomeItem(tabela, ref)
  const st = mudou.status
  const para = st ? String(st.para ?? '') : null
  const de0 = st ? String(st.de ?? '') : null
  if (st && (para === 'pago' || para === 'recebido')) return `${sujeito} marcou ${artigo(item.g)} ${item.texto} como ${item.g === 'f' ? para.replace(/o$/, 'a') : para}`
  if (st && para === 'cancelado') return `${sujeito} cancelou ${artigo(item.g)} ${item.texto}`
  if (st && (de0 === 'pago' || de0 === 'recebido') && (para === 'aberto' || para === 'atrasado')) return `${sujeito} desfez o pagamento ${de(item.g)} ${item.texto}`
  if (st && para === 'atrasado') return `${sujeito} marcou ${artigo(item.g)} ${item.texto} como ${item.g === 'f' ? 'atrasada' : 'atrasado'}`
  if (mudou.ativo && Object.keys(mudou).length === 1) return `${sujeito} ${mudou.ativo.para ? 'reativou' : 'desativou'} ${artigo(item.g)} ${item.texto}`
  if (tabela === 'extrato_bancario' && (mudou.categoria || mudou.grupo)) return `${sujeito} reclassificou ${artigo(item.g)} ${item.texto}`
  const campos = Object.keys(mudou).map(nomeCampo)
  return `${sujeito} alterou ${listaPt(campos)} ${de(item.g)} ${item.texto}`
}

const VERBO: Record<string, string> = { INSERT: 'criou', UPDATE: 'alterou', DELETE: 'excluiu', EXCLUSAO: 'excluiu' }

/** A frase de um evento (uma linha ou um lote). */
export function frase(e: Evento): string {
  const d = e.detalhe ?? {}
  const sujeito = quem(e)
  const c = coisa(e.alvo)
  const n = e.qtd ?? d.qtd ?? (Array.isArray(d.linhas) ? d.linhas.length : 1)

  switch (e.acao) {
    case 'LOGIN': return `${sujeito} entrou no sistema`
    case 'USUARIO_CRIADO': return `Um novo usuário foi criado${(d as { autorizado?: boolean }).autorizado === false ? ' (sem permissão de acesso)' : ''}`
    case 'PAPEL_ALTERADO': return `O nível de acesso de um usuário mudou de ${String(d.de ?? '—')} para ${String(d.para ?? '—')}`
  }
  if (e.acao.startsWith('CONFIG_')) return `${sujeito} ${e.acao === 'CONFIG_DELETE' ? 'apagou' : e.acao === 'CONFIG_INSERT' ? 'criou' : 'alterou'} a configuração “${e.alvo_id ?? '?'}”`

  const verbo = VERBO[e.acao]
  if (!verbo) return `${sujeito}: ${e.acao.toLowerCase().replace(/_/g, ' ')}${e.alvo ? ` (${c.um})` : ''}`

  // Lote (resumo de muitos registros num comando) ou exclusão antiga (EXCLUSAO).
  if (d.lote || e.acao === 'EXCLUSAO') {
    if (e.alvo === 'extrato_bancario' && e.acao === 'INSERT') return `${sujeito} trouxe ${n} ${n === 1 ? c.um : c.varios}`
    if (e.acao === 'UPDATE' && d.campos?.length) {
      if (e.alvo === 'extrato_bancario' && d.campos.some((k) => k === 'categoria' || k === 'grupo')) return `${sujeito} reclassificou ${n} ${c.varios}`
      return `${sujeito} alterou ${listaPt(d.campos.map(nomeCampo))} de ${n} ${n === 1 ? c.um : c.varios}`
    }
    if (n === 1 && Array.isArray(d.linhas) && d.linhas[0]) return `${sujeito} ${verbo} ${artigo(c.g)} ${nomeItem(e.alvo, d.linhas[0] as Record<string, unknown>).texto}`
    return `${sujeito} ${verbo} ${n} ${n === 1 ? c.um : c.varios}`
  }

  const ref = { ...(d.linha ?? {}), ...(d.ref ?? {}) }
  if (e.acao === 'UPDATE') return fraseAlteracao(sujeito, e.alvo, ref, d.mudou ?? {})
  const item = nomeItem(e.alvo, ref)
  return `${sujeito} ${verbo} ${artigo(item.g)} ${item.texto}`
}

// ------------------------------------------------------------------ antes → depois
export type LinhaDiff = { campo: string; antes: string | null; depois: string | null }
const ESCONDER = new Set(['id', 'created_at', 'updated_at', 'criado_em', 'atualizado_em', 'competencia', 'importado_em'])

/** O que mudou, linha a linha. Inclusão: só "depois"; exclusão: só "antes". */
export function diff(e: Evento): LinhaDiff[] {
  const d = e.detalhe ?? {}
  if (d.mudou) return Object.entries(d.mudou).map(([k, m]) => ({ campo: nomeCampo(k), antes: valorTexto(k, m.de), depois: valorTexto(k, m.para) }))
  const linha = d.linha ?? (!d.lote && Array.isArray(d.linhas) && d.linhas.length === 1 ? (d.linhas[0] as Record<string, unknown>) : null)
  if (!linha) return []
  const apagou = e.acao === 'DELETE' || e.acao === 'EXCLUSAO'
  return Object.entries(linha)
    .filter(([k, v]) => !ESCONDER.has(k) && v !== null && v !== '' && !(typeof v === 'string' && UUID.test(v)))
    .map(([k, v]) => ({ campo: nomeCampo(k), antes: apagou ? valorTexto(k, v) : null, depois: apagou ? null : valorTexto(k, v) }))
}

// ------------------------------------------------------------------ agrupar
export type Grupo = { chave: string; eventos: Evento[]; frase: string }

/** Junta registros do mesmo comando (mesma transação, quem, tabela e operação):
 *  "A rotina automática criou 3 contas a pagar". Mantém a ordem recebida. */
export function agrupar(eventos: Evento[]): Grupo[] {
  const out: Grupo[] = []
  for (const e of eventos) {
    const tx = e.detalhe?.tx
    const k = tx && !e.detalhe?.lote && e.alvo_id ? `${tx}|${e.alvo}|${e.acao}|${e.ator ?? e.origem}` : null
    const ult = out[out.length - 1]
    if (k && ult && ult.chave === k) { ult.eventos.push(e); continue }
    out.push({ chave: k ?? `e${e.id}`, eventos: [e], frase: '' })
  }
  for (const g of out) {
    if (g.eventos.length === 1) { g.frase = frase(g.eventos[0]); continue }
    const e = g.eventos[0]
    const c = coisa(e.alvo)
    const n = g.eventos.length
    const verbo = e.acao === 'UPDATE' ? 'alterou' : VERBO[e.acao] ?? e.acao.toLowerCase()
    g.frase = `${quem(e)} ${verbo} ${n} ${c.varios}`
  }
  return out
}

/** Texto para a busca livre: frase + valores do detalhe. */
export function textoBusca(e: Evento): string {
  return `${frase(e)} ${JSON.stringify(e.detalhe ?? {})} ${e.ator_email ?? ''}`.toLowerCase()
}
