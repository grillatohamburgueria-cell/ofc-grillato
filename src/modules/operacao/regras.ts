// Regras puras do módulo Operação (testadas em regras.test.ts):
// validade das etiquetas, sugestão de produção pelo histórico e receita em lote.
import { addDays, parseYmd } from '../../lib/format'
import type { LinhaFicha } from '../cmv/tipos'

// ───────────── Etiquetas ─────────────

export type Conservacao = 'refrigerado' | 'congelado' | 'ambiente'
export const NOME_CONSERVACAO: Record<Conservacao, string> = { refrigerado: 'Refrigerado', congelado: 'Congelado', ambiente: 'Temperatura ambiente' }

export type PresetEtiqueta = {
  id: string
  nome: string
  conservacao: Conservacao
  /** Validade depois de preparado/aberto, em horas. */
  validadeHoras: number
  /** Texto livre de temperatura, ex.: "0 a 4 °C". */
  temperatura: string | null
  observacao: string | null
  ordem: number
}

/** Data e hora de validade: início + horas. */
export function calcularValidade(inicio: Date, horas: number): Date {
  return new Date(inicio.getTime() + horas * 3600_000)
}

/** Converte o que a pessoa digitou (número + unidade) em horas. */
export function paraHoras(valor: number, unidade: 'horas' | 'dias'): number {
  return unidade === 'dias' ? valor * 24 : valor
}
/** Mostra horas do jeito mais natural: 72 → "3 dias", 36 → "36 horas". */
export function textoValidade(horas: number): string {
  if (horas >= 24 && horas % 24 === 0) {
    const d = horas / 24
    return `${d} dia${d > 1 ? 's' : ''}`
  }
  return `${+horas.toFixed(2)} hora${horas === 1 ? '' : 's'}`
}

const p2 = (n: number) => String(n).padStart(2, '0')
/** 21/12/26 14:30 (ano com 2 dígitos para caber na etiqueta). */
export function dataHoraCurta(d: Date): string {
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)} ${p2(d.getHours())}:${p2(d.getMinutes())}`
}
/** Valor para <input type="datetime-local"> no horário local. */
export function paraInputDataHora(d: Date): string {
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`
}
export function deInputDataHora(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s)
  if (!m) return null
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])
}

/** Tamanhos comuns de etiqueta térmica (largura × altura em mm). */
export const TAMANHOS = {
  '60x40': { nome: 'Etiqueta 60 × 40 mm', w: 60, h: 40 },
  '50x30': { nome: 'Etiqueta 50 × 30 mm', w: 50, h: 30 },
  '40x25': { nome: 'Etiqueta 40 × 25 mm', w: 40, h: 25 },
  'rolo58': { nome: 'Bobina 58 mm (cupom)', w: 58, h: 40 },
  'rolo80': { nome: 'Bobina 80 mm (cupom)', w: 80, h: 50 },
} as const
export type TamanhoId = keyof typeof TAMANHOS

/** Limita cópias entre 1 e 100 para não travar a impressora por engano. */
export const copiasValidas = (n: number) => Math.max(1, Math.min(100, Math.floor(Number.isFinite(n) ? n : 1)))

// ───────────── Produção do dia ─────────────

export type VendaItem = { data: string; produtoId: string; quantidade: number }

/**
 * Média de unidades vendidas por produto no mesmo dia da semana, nas últimas `semanas`
 * (sem contar hoje). Só entram os dias em que houve venda (dia fechado não puxa a média para baixo).
 */
export function mediaMesmoDiaSemana(vendas: VendaItem[], diaSemana: number, hoje: string, semanas: number): { dias: string[]; medias: Map<string, number> } {
  const inicio = addDays(hoje, -7 * semanas)
  const doDia = vendas.filter((v) => v.data >= inicio && v.data < hoje && parseYmd(v.data).getDay() === diaSemana)
  const dias = [...new Set(doDia.map((v) => v.data))].sort()
  const soma = new Map<string, number>()
  for (const v of doDia) soma.set(v.produtoId, (soma.get(v.produtoId) ?? 0) + v.quantidade)
  const medias = new Map<string, number>()
  if (dias.length) for (const [id, s] of soma) medias.set(id, s / dias.length)
  return { dias, medias }
}

export type SugestaoInsumo = {
  insumoId: string
  total: number
  /** Porções por tamanho: quantidade por unidade vendida → número de porções (ex.: 90 g → 12). */
  porcoes: { tamanho: number; quantidade: number }[]
}
export type Sugestao = {
  insumos: SugestaoInsumo[]
  /** Preparos da casa (produtos usados como componente, ex.: molho), em porções. */
  preparos: { produtoId: string; porcoes: number }[]
  /** Produtos vendidos que não têm ficha: não entram na conta. */
  semFicha: string[]
}

/**
 * O que preparar: média de vendas × ficha técnica, mais uma folga (fração, ex.: 0.1 = 10%).
 * Insumos usados direto na montagem saem em quantidade e porções; preparos da casa saem em porções
 * (os ingredientes deles ficam na receita em lote).
 */
export function sugerirProducao(medias: Map<string, number>, porProduto: Map<string, LinhaFicha[]>, folga: number): Sugestao {
  const ins = new Map<string, Map<number, number>>()
  const prep = new Map<string, number>()
  const semFicha: string[] = []
  const fator = 1 + Math.max(0, folga)
  const visitar = (produtoId: string, unidades: number, caminho: string[]) => {
    for (const l of porProduto.get(produtoId) ?? []) {
      if (l.insumoId) {
        const m = ins.get(l.insumoId) ?? new Map<number, number>()
        m.set(l.quantidade, (m.get(l.quantidade) ?? 0) + unidades)
        ins.set(l.insumoId, m)
      } else if (l.componenteId && !caminho.includes(l.componenteId) && caminho.length < 12) {
        const porcoes = unidades * l.quantidade
        prep.set(l.componenteId, (prep.get(l.componenteId) ?? 0) + porcoes)
        // preparo dentro de preparo (ex.: molho que usa outro molho)
        acumularSubpreparos(l.componenteId, porcoes, [...caminho, produtoId])
      }
    }
  }
  const acumularSubpreparos = (preparoId: string, porcoes: number, caminho: string[]) => {
    for (const s of porProduto.get(preparoId) ?? []) {
      if (!s.componenteId || caminho.includes(s.componenteId) || caminho.length >= 12) continue
      const q = porcoes * s.quantidade
      prep.set(s.componenteId, (prep.get(s.componenteId) ?? 0) + q)
      acumularSubpreparos(s.componenteId, q, [...caminho, preparoId])
    }
  }
  for (const [produtoId, media] of medias) {
    if (!(media > 0)) continue
    if (!porProduto.get(produtoId)?.length) { semFicha.push(produtoId); continue }
    visitar(produtoId, media * fator, [])
  }
  return {
    insumos: [...ins].map(([insumoId, m]) => {
      const porcoes = [...m].map(([tamanho, quantidade]) => ({ tamanho, quantidade })).sort((a, b) => b.quantidade - a.quantidade)
      return { insumoId, total: porcoes.reduce((s, p) => s + p.tamanho * p.quantidade, 0), porcoes }
    }),
    preparos: [...prep].map(([produtoId, porcoes]) => ({ produtoId, porcoes })),
    semFicha,
  }
}

/** Arredonda para cima num passo prático (10 g/ml para quantidades grandes, 1 para unidades). */
export function arredondarParaCima(q: number, unidade: string): number {
  const u = unidade.toLowerCase()
  if ((u === 'g' || u === 'ml') && q >= 100) return Math.ceil(q / 10) * 10
  if (u === 'un') return Math.ceil(q - 1e-9)
  return Math.ceil(q * 10 - 1e-9) / 10
}

// ───────────── Receita em lote ─────────────

/** Multiplica cada linha da ficha pelo número de unidades/porções do lote. */
export function escalarLinhas<T extends { quantidade: number }>(linhas: T[], unidades: number): T[] {
  const n = Number.isFinite(unidades) && unidades > 0 ? unidades : 0
  return linhas.map((l) => ({ ...l, quantidade: l.quantidade * n }))
}
