// Regras puras do módulo Compras (testadas em regras.test.ts).
// Nada aqui inventa número: quando falta dado, devolve null e a tela explica.
import { addDays } from '../../lib/format'
import type { Boleto, Compra, Conservacao, Fornecedor, InsumoC, ItemNota, NotaEntrada } from './tipos'

// ───────────── Textos e unidades ─────────────

/** Igual ao f_norm do banco: sem acento, maiúsculas, espaços simples. */
export function normalizar(s: string | null | undefined): string {
  return (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase()
}

const SINONIMOS: Record<string, string> = {
  KG: 'kg', KGS: 'kg', QUILO: 'kg', G: 'g', GR: 'g', GRAMA: 'g', GRAMAS: 'g',
  L: 'l', LT: 'l', LITRO: 'l', ML: 'ml',
  UN: 'un', UND: 'un', UNID: 'un', UNIDADE: 'un', UN1: 'un', PC: 'un', PCA: 'un', PECA: 'un',
  CX: 'cx', CAIXA: 'cx', PCT: 'pct', PACOTE: 'pct', FD: 'fd', FARDO: 'fd', DZ: 'dz', DUZIA: 'dz',
  BD: 'bd', BALDE: 'bd', GL: 'gl', GALAO: 'gl', FR: 'fr', FRASCO: 'fr', RL: 'rl', ROLO: 'rl', MACO: 'maco',
}
/** Unidade padronizada em minúsculas ("KG" → "kg", "UN1" → "un"). null se vazia. */
export function unidadePadrao(u: string | null | undefined): string | null {
  const n = normalizar(u).replace(/[^A-Z0-9]/g, '')
  if (!n) return null
  return SINONIMOS[n] ?? n.toLowerCase()
}

/** Conversões que não dependem do produto (massa e volume). */
const FIXAS: Record<string, Record<string, number>> = {
  kg: { g: 1000, kg: 1 }, g: { g: 1, kg: 0.001 },
  l: { ml: 1000, l: 1 }, ml: { ml: 1, l: 0.001 },
  dz: { un: 12, dz: 1 },
}

/**
 * Sugere quantas unidades de USO do insumo há em 1 unidade da nota.
 * - mesma unidade da nota e de uso → 1
 * - unidade da nota = unidade de compra do insumo → fator do cadastro do insumo
 * - massa/volume (kg→g, l→ml, dz→un) → conversão fixa
 * - caso contrário null: quem conhece o produto precisa dizer (ex.: 1 caixa = quantas unidades?).
 */
export function fatorSugerido(unidadeNota: string | null, insumo: Pick<InsumoC, 'unidadeUso' | 'unidadeCompra' | 'fator'>): number | null {
  const n = unidadePadrao(unidadeNota)
  const uso = unidadePadrao(insumo.unidadeUso)
  const compra = unidadePadrao(insumo.unidadeCompra)
  if (!n || !uso) return null
  if (n === uso) return 1
  if (compra && n === compra && insumo.fator && insumo.fator > 0) return insumo.fator
  const f = FIXAS[n]?.[uso]
  return f ?? null
}

/** Quantidade da nota convertida para unidade de uso. null se faltar quantidade ou fator. */
export function converter(quantidade: number | null, fator: number | null): number | null {
  if (quantidade == null || fator == null || !(fator > 0)) return null
  return Math.round(quantidade * fator * 10000) / 10000
}

/** Preço por unidade de USO de um item de nota. Prefere total ÷ quantidade convertida (inclui desconto). */
export function precoPorUso(item: Pick<ItemNota, 'valorTotal' | 'valorUnitario' | 'qtdConvertida' | 'quantidade' | 'fator'>): number | null {
  const qtd = item.qtdConvertida ?? converter(item.quantidade, item.fator)
  if (item.valorTotal != null && item.valorTotal > 0 && qtd != null && qtd > 0) return item.valorTotal / qtd
  if (item.valorUnitario != null && item.valorUnitario > 0 && item.fator != null && item.fator > 0) return item.valorUnitario / item.fator
  return null
}

// ───────────── Preços ─────────────

/** Compras com preço conhecido, a partir dos itens de nota ligados a um insumo. */
export function comprasDosItens(notas: NotaEntrada[], itens: ItemNota[]): Compra[] {
  const nf = new Map(notas.map((n) => [n.id, n]))
  const out: Compra[] = []
  for (const i of itens) {
    const n = nf.get(i.nfId)
    if (!n || !i.insumoId || i.statusMatch === 'ignorado' || n.status === 'descartada') continue
    const data = n.dataEmissao ?? n.criadaEm?.slice(0, 10)
    const preco = precoPorUso(i)
    if (!data || preco == null) continue
    out.push({ insumoId: i.insumoId, fornecedorId: n.fornecedorId, nfId: n.id, itemId: i.id, data, precoUso: preco, quantidadeUso: i.qtdConvertida ?? converter(i.quantidade, i.fator), valorTotal: i.valorTotal })
  }
  return out.sort((a, b) => a.data.localeCompare(b.data) || a.itemId.localeCompare(b.itemId))
}

export type AlertaPreco = { insumoId: string; ultima: Compra; anterior: Compra; variacao: number }

/**
 * Compara a última compra com a anterior (de outra nota). Alerta quando subiu mais que `limite` (fração: 0.1 = 10%).
 * Várias linhas do mesmo insumo na mesma nota viram um preço médio ponderado.
 */
export function alertaAlta(compras: Compra[], limite: number): AlertaPreco | null {
  if (!compras.length) return null
  const porNota = new Map<string, Compra>()
  for (const c of compras) {
    const atual = porNota.get(c.nfId)
    if (!atual) { porNota.set(c.nfId, { ...c }); continue }
    const q1 = atual.quantidadeUso ?? 0, q2 = c.quantidadeUso ?? 0
    if (q1 + q2 > 0) atual.precoUso = (atual.precoUso * q1 + c.precoUso * q2) / (q1 + q2)
    atual.quantidadeUso = q1 + q2 || null
  }
  const lista = [...porNota.values()].sort((a, b) => a.data.localeCompare(b.data))
  if (lista.length < 2) return null
  const ultima = lista[lista.length - 1]
  const anterior = lista[lista.length - 2]
  if (!(anterior.precoUso > 0)) return null
  const variacao = (ultima.precoUso - anterior.precoUso) / anterior.precoUso
  return variacao > limite ? { insumoId: ultima.insumoId, ultima, anterior, variacao } : null
}

export type MelhorFornecedor = { fornecedorId: string | null; preco: number; data: string; fornecedores: number }

/**
 * Fornecedor com o menor preço na última compra de cada um, dentro de `dias` antes de `hoje`.
 * `fornecedores` diz quantos fornecedores entraram na comparação (1 = não há com quem comparar).
 */
export function maisBaratoRecente(compras: Compra[], hoje: string, dias = 90): MelhorFornecedor | null {
  const desde = addDays(hoje, -dias)
  const ultimaPorForn = new Map<string, Compra>()
  for (const c of compras) {
    if (c.data < desde) continue
    const k = c.fornecedorId ?? '—'
    const atual = ultimaPorForn.get(k)
    if (!atual || c.data >= atual.data) ultimaPorForn.set(k, c)
  }
  let melhor: Compra | null = null
  for (const c of ultimaPorForn.values()) if (!melhor || c.precoUso < melhor.precoUso) melhor = c
  return melhor ? { fornecedorId: melhor.fornecedorId, preco: melhor.precoUso, data: melhor.data, fornecedores: ultimaPorForn.size } : null
}

/** Fornecedor habitual: o cadastrado no insumo ou, sem cadastro, o da compra mais recente. */
export function fornecedorUsual(insumo: Pick<InsumoC, 'id' | 'fornecedorPrincipalId'>, compras: Compra[]): { id: string | null; origem: 'cadastro' | 'historico' | null } {
  if (insumo.fornecedorPrincipalId) return { id: insumo.fornecedorPrincipalId, origem: 'cadastro' }
  let ult: Compra | null = null
  for (const c of compras) if (c.insumoId === insumo.id && c.fornecedorId && (!ult || c.data >= ult.data)) ult = c
  return ult ? { id: ult.fornecedorId, origem: 'historico' } : { id: null, origem: null }
}

// ───────────── Lista de compras ─────────────

export type Sugestao = {
  insumoId: string
  /** Quanto falta, em unidade de uso. */
  faltaUso: number
  /** Quantidade sugerida na unidade de compra (arredondada para cima). null se não houver fator. */
  quantidadeCompra: number | null
  unidadeCompra: string | null
  motivo: string
  /** Saldo negativo no sistema: a contagem está errada, a sugestão é só um ponto de partida. */
  saldoDuvidoso: boolean
}

const fmt = (v: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(v)

/**
 * Sugestão de compra por insumo: repor até o mínimo + `dias` de consumo médio.
 * Só entra quem está abaixo do mínimo ou com saldo para menos de `dias` dias.
 * Sem mínimo e sem consumo conhecido, não há critério: o insumo fica de fora (e aparece como lacuna).
 */
export function sugerirCompra(i: InsumoC, dias: number): Sugestao | null {
  if (!i.ativo) return null
  const minimo = i.estoqueMinimo != null && i.estoqueMinimo > 0 ? i.estoqueMinimo : null
  const consumo = i.consumoDiario != null && i.consumoDiario > 0 ? i.consumoDiario : null
  if (minimo == null && consumo == null) return null
  const saldoDuvidoso = i.estoqueAtual == null || i.estoqueAtual < 0
  const saldo = Math.max(i.estoqueAtual ?? 0, 0)
  const alvo = (minimo ?? 0) + (consumo ?? 0) * dias
  const falta = alvo - saldo
  const abaixoMinimo = minimo != null && saldo <= minimo
  const diasRestantes = consumo ? saldo / consumo : null
  const curto = diasRestantes != null && diasRestantes < dias
  if (!(falta > 0) || !(abaixoMinimo || curto)) return null
  const fator = i.fator && i.fator > 0 ? i.fator : null
  const qtdCompra = fator && i.unidadeCompra ? Math.ceil(falta / fator - 1e-9) : null
  const partes: string[] = []
  if (saldoDuvidoso) partes.push(`saldo no sistema ${i.estoqueAtual == null ? 'desconhecido' : `negativo (${fmt(i.estoqueAtual)} ${i.unidadeUso})`}, considerado zero`)
  else partes.push(`saldo ${fmt(saldo)} ${i.unidadeUso}`)
  if (minimo != null) partes.push(`mínimo ${fmt(minimo)} ${i.unidadeUso}`)
  if (consumo != null) partes.push(`consumo ${fmt(consumo)} ${i.unidadeUso}/dia × ${dias} dias`)
  return { insumoId: i.id, faltaUso: falta, quantidadeCompra: qtdCompra, unidadeCompra: qtdCompra != null ? i.unidadeCompra : null, motivo: partes.join(' · '), saldoDuvidoso }
}

export type LinhaLista = { insumoId: string; nome: string; quantidade: number; unidade: string; preco: number | null }

/** Texto pronto para colar no WhatsApp do fornecedor. */
export function textoPedido(linhas: LinhaLista[], data: string, fornecedor: string | null, obs?: string | null): string {
  const [y, m, d] = data.split('-')
  const corpo = linhas.filter((l) => l.quantidade > 0).map((l) => `• ${fmt(l.quantidade)} ${l.unidade} — ${l.nome}`).join('\n')
  return [
    `Olá${fornecedor ? `, ${fornecedor}` : ''}! Pedido de compra de ${d}/${m}/${y}:`,
    '',
    corpo,
    ...(obs?.trim() ? ['', obs.trim()] : []),
    '',
    'Pode confirmar o valor e a data de entrega? Obrigado!',
  ].join('\n')
}

/** Link do WhatsApp (abre o app). Telefone brasileiro sem DDI ganha 55. */
export function linkWhatsApp(texto: string, telefone?: string | null): string {
  let fone = (telefone ?? '').replace(/\D/g, '')
  if (fone && fone.length <= 11) fone = `55${fone}`
  return `https://wa.me/${fone}?text=${encodeURIComponent(texto)}`
}

// ───────────── Nota ↔ boleto ─────────────

const GENERICAS = new Set(['LTDA', 'EIRELI', 'COMERCIO', 'COMERCIAL', 'DISTRIBUIDORA', 'DISTRIBUICAO', 'ALIMENTOS', 'INDUSTRIA', 'IND', 'COM', 'PRODUTOS', 'EMPRESA', 'SERVICOS', 'ATACADO', 'ATACADISTA', 'BRASIL', 'GRUPO', 'DE', 'DA', 'DO', 'DOS', 'DAS', 'E', 'ME', 'EPP', 'SA', 'S/A', 'MEI'])
/** Palavras que identificam o fornecedor (sem "LTDA", "COMERCIO"...). */
export function palavrasDoNome(nome: string): string[] {
  return [...new Set(normalizar(nome).split(/[^A-Z0-9]+/).filter((p) => p.length >= 4 && !GENERICAS.has(p) && !/^\d+$/.test(p)))]
}
/** O texto do boleto (descrição/beneficiário) cita o fornecedor? É só um indício, não um fato. */
export function nomeParecido(nomeFornecedor: string, texto: string | null | undefined): boolean {
  const alvo = ` ${normalizar(texto).replace(/[^A-Z0-9]+/g, ' ')} `
  return palavrasDoNome(nomeFornecedor).some((p) => alvo.includes(` ${p} `))
}

export type SugestaoBoleto = { boleto: Boleto; pontos: number; motivos: string[] }

/**
 * Boletos que podem ser desta nota: mesmo valor (ou parcela de 2 a 4 vezes), mesmo fornecedor
 * (cadastro ou nome parecido) e vencimento depois da emissão (até 90 dias). Só sugestões: quem confirma é o gestor.
 */
export function sugerirBoletos(nf: NotaEntrada, boletos: Boleto[], fornecedor: Fornecedor | null): SugestaoBoleto[] {
  if (nf.valorTotal == null || !(nf.valorTotal > 0)) return []
  const out: SugestaoBoleto[] = []
  for (const b of boletos) {
    if (b.status === 'cancelado' || (b.nfEntradaId && b.nfEntradaId !== nf.id)) continue
    const motivos: string[] = []
    let pontos = 0
    if (Math.abs(b.valor - nf.valorTotal) <= 0.01) { pontos += 50; motivos.push('mesmo valor da nota') }
    else {
      const k = [2, 3, 4].find((n) => Math.abs(b.valor * n - nf.valorTotal!) <= 0.02 * n)
      if (k) { pontos += 30; motivos.push(`valor de 1 parcela em ${k}x`) } else continue
    }
    if (nf.fornecedorId && b.fornecedorId === nf.fornecedorId) { pontos += 35; motivos.push('mesmo fornecedor no cadastro') }
    else if (fornecedor && (nomeParecido(fornecedor.nome, b.descricao) || nomeParecido(fornecedor.nome, b.observacoes))) { pontos += 25; motivos.push('nome do fornecedor parecido') }
    if (nf.dataEmissao) {
      if (b.vencimento >= nf.dataEmissao && b.vencimento <= addDays(nf.dataEmissao, 90)) { pontos += 15; motivos.push('vence depois da emissão') }
      else if (b.vencimento < addDays(nf.dataEmissao, -5)) pontos -= 40
    }
    if (pontos >= 50) out.push({ boleto: b, pontos, motivos })
  }
  return out.sort((a, b) => b.pontos - a.pontos || a.boleto.vencimento.localeCompare(b.boleto.vencimento))
}

/** Boletos em aberto de um fornecedor: ligados pelo cadastro (fato) e por nome parecido (sugestão). */
export function boletosDoFornecedor(f: Fornecedor, boletos: Boleto[]): { ligados: Boleto[]; sugeridos: Boleto[] } {
  const abertos = boletos.filter((b) => b.status === 'aberto' || b.status === 'atrasado')
  const ligados = abertos.filter((b) => b.fornecedorId === f.id)
  const sugeridos = abertos.filter((b) => !b.fornecedorId && (nomeParecido(f.nome, b.descricao) || nomeParecido(f.nome, b.observacoes)))
  return { ligados, sugeridos }
}

// ───────────── Chave de acesso ─────────────

/** Chave de NF-e/NFC-e: 44 dígitos com dígito verificador (módulo 11) correto. */
export function chaveValida(chave: string): boolean {
  const d = chave.replace(/\D/g, '')
  if (d.length !== 44) return false
  let soma = 0
  let peso = 2
  for (let i = 42; i >= 0; i--) {
    soma += Number(d[i]) * peso
    peso = peso === 9 ? 2 : peso + 1
  }
  const resto = soma % 11
  const dv = resto < 2 ? 0 : 11 - resto
  return dv === Number(d[43])
}

// ───────────── Recebimento ─────────────

/**
 * Limites de temperatura na chegada — ponto de partida comum (produto resfriado até 7 °C, congelado
 * -12 °C ou menos). NÃO é regra oficial: vale o que estiver no rótulo e o que a vigilância da cidade pedir.
 */
export const LIMITE_PADRAO: Record<Exclude<Conservacao, 'ambiente'>, number> = { refrigerado: 7, congelado: -12 }

export function temperaturaOk(conservacao: Conservacao, temperatura: number | null, limites = LIMITE_PADRAO): boolean | null {
  if (conservacao === 'ambiente') return true
  if (temperatura == null) return null
  return temperatura <= limites[conservacao]
}

/** Palpite de conservação pela categoria do insumo (a pessoa pode trocar na tela). */
export function conservacaoPorCategoria(categoria: string | null, nome = ''): Conservacao {
  const t = normalizar(`${categoria ?? ''} ${nome}`)
  if (/CONGELAD/.test(t)) return 'congelado'
  if (/CARNE|QUEIJO|BACON|FRANGO|LATICIN|LEITE|CREME|MUSSARELA|CHEDDAR|PRESUNTO/.test(t)) return 'refrigerado'
  return 'ambiente'
}

export type ProblemaItem = 'quantidade' | 'temperatura' | 'validade' | 'embalagem'

/** O que está errado num item recebido. `hoje` para checar validade vencida. */
export function problemasDoItem(i: { conservacao: Conservacao; quantidadeEsperada: number | null; quantidadeRecebida: number | null; temperatura: number | null; validade: string | null; embalagemOk: boolean }, hoje: string): ProblemaItem[] {
  const p: ProblemaItem[] = []
  if (i.quantidadeEsperada != null && i.quantidadeRecebida != null && Math.abs(i.quantidadeRecebida - i.quantidadeEsperada) > 1e-9) p.push('quantidade')
  if (temperaturaOk(i.conservacao, i.temperatura) === false) p.push('temperatura')
  if (i.validade && i.validade < hoje) p.push('validade')
  if (!i.embalagemOk) p.push('embalagem')
  return p
}

/** Status do pedido depois de um recebimento. */
export function statusAposRecebimento(itens: { quantidade: number; recebidaTotal: number }[]): 'recebido' | 'recebido_parcial' {
  return itens.every((i) => i.recebidaTotal + 1e-9 >= i.quantidade) ? 'recebido' : 'recebido_parcial'
}

/** Total por mês (YYYY-MM) das notas, sem descartadas. Valor desconhecido não soma (e é contado à parte). */
export function totalPorMes(notas: NotaEntrada[]): { mes: string; total: number; semValor: number }[] {
  const m = new Map<string, { total: number; semValor: number }>()
  for (const n of notas) {
    const data = n.dataEmissao ?? n.criadaEm?.slice(0, 10)
    if (!data || n.status === 'descartada') continue
    const k = data.slice(0, 7)
    const a = m.get(k) ?? { total: 0, semValor: 0 }
    if (n.valorTotal == null) a.semValor++
    else a.total += n.valorTotal
    m.set(k, a)
  }
  return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([mes, v]) => ({ mes, ...v }))
}
