// Leitura de boletos no padrão FEBRABAN — funções puras, sem acesso ao banco.
//
// Dois tipos:
//  • Boleto bancário (cobrança): linha digitável de 47 dígitos / código de barras de 44.
//    Código de barras: banco(3) moeda(1) DV geral(1) fator de vencimento(4) valor(10) campo livre(25).
//    Linha digitável:  campo 1 = banco+moeda+livre[0..5]+DV10 | campo 2 = livre[5..15]+DV10 |
//                      campo 3 = livre[15..25]+DV10 | campo 4 = DV geral (módulo 11) | campo 5 = fator+valor.
//  • Arrecadação / convênio (concessionárias, tributos): começa com 8. Linha de 48 dígitos
//    (4 blocos de 11 + DV) / código de barras de 44.
//    Código de barras: 8 + segmento(1) + identificador de valor(1) + DV geral(1) + valor(11) + empresa/órgão + livre.
//    Identificador 6/7 → DVs por módulo 10; 8/9 → módulo 11. 6/8 = valor em reais; 7/9 = quantidade de moeda (referência).
//
// Fator de vencimento: número de dias desde a data-base 07/10/1997 (fator 1000 = 03/07/2000).
// O fator chegou a 9999 em 21/02/2025; a partir de 22/02/2025 ele recomeça em 1000 (nova data-base 29/05/2022,
// ou seja, 22/02/2025 = fator 1000). Como um mesmo fator vale para dois ciclos, escolhemos a data do ciclo
// mais próxima da data de referência (hoje). Fator 0000 = boleto sem vencimento.

import { addDays, parseYmd } from '../../lib/format'

export type TipoBoleto = 'bancario' | 'convenio'

export type BoletoLido = {
  tipo: TipoBoleto
  /** Linha digitável só com dígitos (47 ou 48). */
  linha: string
  /** Código de barras (44 dígitos). */
  codigoBarras: string
  /** Valor em reais; null quando o boleto não traz valor (o usuário informa). */
  valor: number | null
  /** 'YYYY-MM-DD'; null quando o boleto não traz vencimento. */
  vencimento: string | null
  /** Código do banco (bancário) ou do segmento (convênio). */
  banco: string | null
  segmento: string | null
  /** Observações sobre o que não pôde ser lido. */
  avisos: string[]
}

export type ResultadoLeitura = { ok: true; boleto: BoletoLido } | { ok: false; erro: string }

export const SEGMENTOS: Record<string, string> = {
  '1': 'Prefeituras',
  '2': 'Saneamento (água e esgoto)',
  '3': 'Energia elétrica e gás',
  '4': 'Telecomunicações',
  '5': 'Órgãos governamentais',
  '6': 'Carnês e assemelhados',
  '7': 'Multas de trânsito',
  '9': 'Uso exclusivo do banco',
}

export const somenteDigitos = (s: string) => (s ?? '').replace(/\D/g, '')

/** Módulo 10 (pesos 2,1,2,1… da direita para a esquerda, somando os algarismos de cada produto). */
export function modulo10(num: string): number {
  let soma = 0
  let peso = 2
  for (let i = num.length - 1; i >= 0; i--) {
    let p = Number(num[i]) * peso
    if (p > 9) p = Math.floor(p / 10) + (p % 10)
    soma += p
    peso = peso === 2 ? 1 : 2
  }
  return (10 - (soma % 10)) % 10
}

/** Soma ponderada do módulo 11 (pesos 2 a 9, da direita para a esquerda). */
function soma11(num: string): number {
  let soma = 0
  let peso = 2
  for (let i = num.length - 1; i >= 0; i--) {
    soma += Number(num[i]) * peso
    peso = peso === 9 ? 2 : peso + 1
  }
  return soma
}

/** DV geral do boleto bancário: 11 − resto; se der 0, 10 ou 11, vale 1. */
export function modulo11Bancario(num: string): number {
  const dv = 11 - (soma11(num) % 11)
  return dv === 0 || dv === 10 || dv === 11 ? 1 : dv
}

/** DV do convênio por módulo 11: resto 0 ou 1 → 0; resto 10 → 1; senão 11 − resto. */
export function modulo11Convenio(num: string): number {
  const r = soma11(num) % 11
  if (r === 0 || r === 1) return 0
  if (r === 10) return 1
  return 11 - r
}

const BASE_ANTIGA = '1997-10-07'
/** Data em que o fator volta a 1000 (dia seguinte ao fator 9999 do ciclo antigo). */
export const REINICIO_FATOR = '2025-02-22'

/**
 * Converte o fator de vencimento (4 dígitos) em data, escolhendo o ciclo mais próximo da referência.
 * 0 → null (sem vencimento). Fatores abaixo de 1000 não existem → null.
 */
export function fatorParaData(fator: number, referencia: string): string | null {
  if (!Number.isInteger(fator) || fator < 1000 || fator > 9999) return null
  const candidatos: string[] = [addDays(BASE_ANTIGA, fator)]
  // Ciclos novos: 22/02/2025 = 1000, e a cada 9000 dias o fator recomeça.
  for (let ciclo = 0; ciclo < 3; ciclo++) candidatos.push(addDays(REINICIO_FATOR, fator - 1000 + 9000 * ciclo))
  const ref = parseYmd(referencia).getTime()
  return candidatos.reduce((melhor, d) =>
    Math.abs(parseYmd(d).getTime() - ref) < Math.abs(parseYmd(melhor).getTime() - ref) ? d : melhor)
}

/** Inverso de fatorParaData (útil para montar boletos de teste e conferir). */
export function dataParaFator(data: string): number {
  const dias = (a: string, b: string) => Math.round((parseYmd(b).getTime() - parseYmd(a).getTime()) / 86400000)
  if (data < REINICIO_FATOR) return dias(BASE_ANTIGA, data)
  return 1000 + (dias(REINICIO_FATOR, data) % 9000)
}

// ───────────── Boleto bancário ─────────────

function linhaParaBarrasBancario(l: string): string {
  return l.slice(0, 4) + l[32] + l.slice(33, 47) + l.slice(4, 9) + l.slice(10, 20) + l.slice(21, 31)
}
function barrasParaLinhaBancario(b: string): string {
  const livre = b.slice(19, 44)
  const c1 = b.slice(0, 4) + livre.slice(0, 5)
  const c2 = livre.slice(5, 15)
  const c3 = livre.slice(15, 25)
  return c1 + modulo10(c1) + c2 + modulo10(c2) + c3 + modulo10(c3) + b[4] + b.slice(5, 19)
}

function lerBancarioBarras(b: string, linha: string, referencia: string): ResultadoLeitura {
  const dv = modulo11Bancario(b.slice(0, 4) + b.slice(5))
  if (Number(b[4]) !== dv) return { ok: false, erro: 'O dígito verificador geral não confere. Algum número foi digitado errado.' }
  const avisos: string[] = []
  const fator = Number(b.slice(5, 9))
  const centavos = Number(b.slice(9, 19))
  let vencimento: string | null = null
  if (fator === 0) avisos.push('O boleto não traz data de vencimento: informe a data.')
  else {
    vencimento = fatorParaData(fator, referencia)
    if (!vencimento) avisos.push('Fator de vencimento inválido: informe a data.')
  }
  const valor = centavos > 0 ? centavos / 100 : null
  if (valor == null) avisos.push('O boleto não traz valor (valor livre): informe o valor.')
  return { ok: true, boleto: { tipo: 'bancario', linha, codigoBarras: b, valor, vencimento, banco: b.slice(0, 3), segmento: null, avisos } }
}

// ───────────── Convênio / arrecadação ─────────────

function dvConvenio(idValor: string) {
  return idValor === '6' || idValor === '7' ? modulo10 : idValor === '8' || idValor === '9' ? modulo11Convenio : null
}

function lerConvenioBarras(b: string, linha: string): ResultadoLeitura {
  const idValor = b[2]
  const calc = dvConvenio(idValor)
  if (!calc) return { ok: false, erro: `Identificador de valor "${idValor}" inválido (o terceiro dígito deve ser 6, 7, 8 ou 9).` }
  if (Number(b[3]) !== calc(b.slice(0, 3) + b.slice(4))) return { ok: false, erro: 'O dígito verificador geral não confere. Algum número foi digitado errado.' }
  const avisos: string[] = []
  const bruto = Number(b.slice(4, 15))
  let valor: number | null = null
  if (idValor === '6' || idValor === '8') valor = bruto > 0 ? bruto / 100 : null
  else avisos.push('Este código traz um valor de referência (quantidade de moeda), não o valor em reais: confira o valor.')
  if ((idValor === '6' || idValor === '8') && valor == null) avisos.push('O código não traz valor: informe o valor.')
  avisos.push('Contas de consumo e tributos não trazem o vencimento no código: informe a data.')
  return { ok: true, boleto: { tipo: 'convenio', linha, codigoBarras: b, valor, vencimento: null, banco: null, segmento: b[1], avisos } }
}

// ───────────── Entrada principal ─────────────

/**
 * Lê uma linha digitável (47 ou 48 dígitos) ou um código de barras (44 dígitos).
 * Aceita pontos, espaços e traços. Valida todos os dígitos verificadores.
 */
export function lerBoleto(entrada: string, referencia: string): ResultadoLeitura {
  const d = somenteDigitos(entrada)
  if (!d) return { ok: false, erro: 'Cole a linha digitável ou o código de barras.' }

  if (d.length === 44) {
    if (d[0] === '8') return lerConvenioBarras(d, barrasParaLinhaConvenio(d))
    return lerBancarioBarras(d, barrasParaLinhaBancario(d), referencia)
  }

  if (d.length === 48) {
    if (d[0] !== '8') return { ok: false, erro: 'Linha de 48 dígitos é de conta de consumo/tributo e deve começar com 8.' }
    const calc = dvConvenio(d[2])
    if (!calc) return { ok: false, erro: `Identificador de valor "${d[2]}" inválido (o terceiro dígito deve ser 6, 7, 8 ou 9).` }
    for (let i = 0; i < 4; i++) {
      const bloco = d.slice(i * 12, i * 12 + 11)
      if (Number(d[i * 12 + 11]) !== calc(bloco)) return { ok: false, erro: `O ${i + 1}º bloco está errado (dígito verificador não confere). Confira os números desse trecho: ${d.slice(i * 12, i * 12 + 12)}.` }
    }
    const barras = [0, 1, 2, 3].map((i) => d.slice(i * 12, i * 12 + 11)).join('')
    return lerConvenioBarras(barras, d)
  }

  if (d.length === 47) {
    if (d[0] === '8') return { ok: false, erro: 'Linhas que começam com 8 são de conta de consumo e têm 48 dígitos. Falta algum número?' }
    const campos: [number, number, string][] = [[0, 9, '1º'], [10, 20, '2º'], [21, 31, '3º']]
    for (const [ini, fim, nome] of campos) {
      if (Number(d[fim]) !== modulo10(d.slice(ini, fim))) return { ok: false, erro: `O ${nome} campo da linha está errado (dígito verificador não confere). Confira: ${d.slice(ini, fim + 1)}.` }
    }
    return lerBancarioBarras(linhaParaBarrasBancario(d), d, referencia)
  }

  if (d.length < 44) return { ok: false, erro: `A linha tem ${d.length} dígitos. Boleto bancário tem 47 e conta de consumo tem 48. Faltam números.` }
  return { ok: false, erro: `A linha tem ${d.length} dígitos. Boleto bancário tem 47 e conta de consumo tem 48. Sobram números.` }
}

function barrasParaLinhaConvenio(b: string): string {
  const calc = dvConvenio(b[2]) ?? modulo10
  return [0, 1, 2, 3].map((i) => { const bl = b.slice(i * 11, i * 11 + 11); return bl + calc(bl) }).join('')
}

/** Linha formatada para exibição: 00190.00009 01234.567004 … */
export function formatarLinha(linha: string): string {
  const d = somenteDigitos(linha)
  if (d.length === 47) return `${d.slice(0, 5)}.${d.slice(5, 10)} ${d.slice(10, 15)}.${d.slice(15, 21)} ${d.slice(21, 26)}.${d.slice(26, 32)} ${d[32]} ${d.slice(33)}`
  if (d.length === 48) return [0, 1, 2, 3].map((i) => `${d.slice(i * 12, i * 12 + 11)}-${d[i * 12 + 11]}`).join(' ')
  return d
}

// ───────────── Montagem (usada em testes e no modo demonstração) ─────────────

/** Monta uma linha digitável bancária válida a partir das partes. livre = 25 dígitos. */
export function montarLinhaBancaria(banco: string, vencimento: string | null, valor: number, livre: string): string {
  const fator = vencimento ? String(dataParaFator(vencimento)).padStart(4, '0') : '0000'
  const centavos = String(Math.round(valor * 100)).padStart(10, '0')
  const semDv = banco.padStart(3, '0') + '9' + fator + centavos + livre.padStart(25, '0')
  const barras = semDv.slice(0, 4) + modulo11Bancario(semDv) + semDv.slice(4)
  return barrasParaLinhaBancario(barras)
}

/** Monta uma linha de convênio (48) válida. idValor 6/7 (mód. 10) ou 8/9 (mód. 11). resto = 29 dígitos (empresa + livre). */
export function montarLinhaConvenio(segmento: string, idValor: '6' | '7' | '8' | '9', valor: number, resto: string): string {
  const semDv = '8' + segmento + idValor + String(Math.round(valor * 100)).padStart(11, '0') + resto.padStart(29, '0')
  const calc = dvConvenio(idValor)!
  const barras = semDv.slice(0, 3) + calc(semDv) + semDv.slice(3)
  return barrasParaLinhaConvenio(barras)
}

// ───────────── Achar a linha num texto (PDF) ─────────────

const RX_BANCARIO = /\d{5}[.\s]?\d{5}\s*\d{5}[.\s]?\d{6}\s*\d{5}[.\s]?\d{6}\s*\d\s*\d{14}/g
const RX_CONVENIO = /8\d{10}[\s-]*\d\s*\d{11}[\s-]*\d\s*\d{11}[\s-]*\d\s*\d{11}[\s-]*\d/g

/** Procura no texto (ex.: extraído de um PDF) a primeira linha digitável válida. */
export function acharLinhaNoTexto(texto: string, referencia: string): BoletoLido | null {
  const t = texto.replace(/\u00a0/g, ' ')
  for (const rx of [RX_BANCARIO, RX_CONVENIO]) {
    for (const m of t.matchAll(rx)) {
      const r = lerBoleto(m[0], referencia)
      if (r.ok) return r.boleto
    }
  }
  // Último recurso: sequências longas de dígitos (PDFs que quebram a linha em pedaços estranhos).
  const corrido = t.replace(/[.\s-]/g, '')
  for (const tam of [47, 48]) {
    for (let i = 0; i + tam <= corrido.length; i++) {
      const pedaco = corrido.slice(i, i + tam)
      if (!/^\d+$/.test(pedaco)) continue
      const r = lerBoleto(pedaco, referencia)
      if (r.ok) return r.boleto
    }
  }
  return null
}
