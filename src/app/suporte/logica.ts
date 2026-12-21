// Chat de suporte: regras puras (sem React, sem rede). Testadas em logica.test.ts.
import { CENARIO } from '../../domain/cenario-demo'

export type Msg = { id: string; papel: 'user' | 'assistant'; texto: string; ferramentas?: string[]; exemplo?: boolean }

export const SUGESTOES = [
  'Quanto posso gastar hoje?',
  'Quais boletos vencem esta semana?',
  'Por que o caixa está negativo?',
  'Quais produtos têm o CMV mais alto?',
]

export type EventoSSE = { evento: string; dados: Record<string, unknown> }

/**
 * Lê eventos "event: x / data: {...}" de um pedaço de texto do fluxo.
 * Devolve os eventos completos e o resto (evento ainda incompleto) para o próximo pedaço.
 */
export function lerEventosSSE(buffer: string): { eventos: EventoSSE[]; resto: string } {
  const partes = buffer.replace(/\r\n/g, '\n').split('\n\n')
  const resto = partes.pop() ?? ''
  const eventos: EventoSSE[] = []
  for (const bloco of partes) {
    let evento = 'message'
    const dados: string[] = []
    for (const linha of bloco.split('\n')) {
      if (linha.startsWith('event:')) evento = linha.slice(6).trim()
      else if (linha.startsWith('data:')) dados.push(linha.slice(5).replace(/^ /, ''))
    }
    if (!dados.length) continue
    try {
      const v = JSON.parse(dados.join('\n'))
      if (v && typeof v === 'object' && !Array.isArray(v)) eventos.push({ evento, dados: v as Record<string, unknown> })
    } catch {
      /* evento malformado: ignora */
    }
  }
  return { eventos, resto }
}

export type Trecho = { texto: string; negrito: boolean }
export type Bloco = { tipo: 'p' | 'li' | 'oli'; trechos: Trecho[] }

/** **negrito** → trechos. Sem HTML: o texto vira nós de texto no React. */
export function trechos(linha: string): Trecho[] {
  const out: Trecho[] = []
  const re = /\*\*(.+?)\*\*/g
  let i = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(linha))) {
    if (m.index > i) out.push({ texto: linha.slice(i, m.index), negrito: false })
    out.push({ texto: m[1], negrito: true })
    i = m.index + m[0].length
  }
  if (i < linha.length) out.push({ texto: linha.slice(i), negrito: false })
  return out
}

/**
 * Formata a resposta da IA em blocos simples: parágrafos, itens de lista ("- ", "• ", "1. ")
 * e títulos markdown viram parágrafo em negrito. Nada de HTML vindo da IA.
 */
export function formatarResposta(texto: string): Bloco[] {
  const blocos: Bloco[] = []
  let paragrafo: string[] = []
  const fechar = () => {
    if (paragrafo.length) blocos.push({ tipo: 'p', trechos: trechos(paragrafo.join(' ')) })
    paragrafo = []
  }
  for (const bruta of texto.replace(/\r\n/g, '\n').split('\n')) {
    const linha = bruta.trim()
    if (!linha) { fechar(); continue }
    const titulo = linha.match(/^#{1,6}\s+(.*)$/)
    const item = linha.match(/^[-*•]\s+(.*)$/)
    const numerado = linha.match(/^(\d{1,2})[.)]\s+(.*)$/)
    if (titulo) { fechar(); blocos.push({ tipo: 'p', trechos: [{ texto: titulo[1].replace(/\*\*/g, ''), negrito: true }] }) }
    else if (item) { fechar(); blocos.push({ tipo: 'li', trechos: trechos(item[1]) }) }
    else if (numerado) { fechar(); blocos.push({ tipo: 'oli', trechos: trechos(`${numerado[1]}. ${numerado[2]}`) }) }
    else paragrafo.push(linha)
  }
  fechar()
  return blocos
}

/** Mensagem clara para cada erro HTTP da função. */
export function mensagemDeErro(status: number, doServidor?: string | null): string {
  if (status === 503) return doServidor || 'O chat ainda não foi configurado. Peça ao administrador para cadastrar a chave da IA.'
  if (status === 429) return doServidor || 'Muitas perguntas em pouco tempo. Tente de novo mais tarde.'
  if (status === 401) return 'Sua sessão expirou. Saia e entre de novo.'
  if (status === 403) return doServidor || 'Sua conta não tem acesso ao chat.'
  if (status === 404) return 'O chat ainda não está disponível no servidor.'
  if (status === 400 && doServidor) return doServidor
  return 'Não foi possível falar com o suporte agora. Tente de novo.'
}

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** Conversa de exemplo do modo demonstração (números do cenário fictício). */
export function conversaDemo(): Msg[] {
  const saldo = CENARIO.contas.reduce((t, c) => t + c.saldo, 0)
  return [
    { id: 'demo-1', papel: 'user', texto: 'Quanto posso gastar hoje?', exemplo: true },
    {
      id: 'demo-2',
      papel: 'assistant',
      exemplo: true,
      ferramentas: ['saldos das contas', 'contas a pagar'],
      texto: [
        `Hoje o saldo das contas da empresa é **${brl(saldo)}** (fonte: saldos das contas sincronizadas).`,
        '',
        `Nos próximos 7 dias vencem contas que somam mais do que isso, e há **${brl(CENARIO.repasseIfoodAtrasado)}** de repasse do iFood ainda não caído na conta.`,
        '',
        '- Faturamento não é dinheiro disponível: o repasse do iFood chega depois, com taxas.',
        '- Sugestão: segure compras que não sejam insumo do dia até o repasse cair.',
        '',
        'Não dá para gastar nada extra hoje sem atrasar algum pagamento.',
      ].join('\n'),
    },
  ]
}

export const RESPOSTA_DEMO =
  'Este é o modo demonstração: o chat não consulta a IA nem dados reais. Entre com sua conta para conversar com o suporte de verdade.'
