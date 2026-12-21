// Procura um código lido no cadastro de códigos (insumo_codigos) e nos campos
// antigos do insumo (insumos.codigo_barras / insumos.ean13). Função pura.
import { gtinValido, normalizarCodigo, pareceGtin, TAMANHO_MAX, variantes } from './ean'

export type CodigoInsumo = {
  codigo: string
  insumoId: string
  /** Quantas unidades de COMPRA este código representa (ex.: fardo com 12 latas, se a unidade é lata). */
  fator: number
  descricao: string | null
  /** 'mapa' = insumo_codigos; 'cadastro' = campo do próprio insumo. */
  origem: 'mapa' | 'cadastro'
}

export type IndiceCodigos = Map<string, CodigoInsumo>

/** Monta o índice. Em caso de código repetido, vale o do mapa (insumo_codigos). */
export function criarIndice(regs: CodigoInsumo[]): IndiceCodigos {
  const m: IndiceCodigos = new Map()
  for (const r of [...regs].sort((a, b) => (a.origem === b.origem ? 0 : a.origem === 'mapa' ? 1 : -1))) {
    const c = normalizarCodigo(r.codigo)
    if (!c) continue
    m.set(c, { ...r, codigo: c, fator: r.fator > 0 && Number.isFinite(r.fator) ? r.fator : 1 })
  }
  return m
}

export function procurarCodigo(indice: IndiceCodigos, codigo: string): CodigoInsumo | null {
  for (const v of variantes(normalizarCodigo(codigo))) {
    const r = indice.get(v)
    if (r) return r
  }
  return null
}

export type ResultadoLeitura =
  | { tipo: 'achou'; codigo: string; reg: CodigoInsumo }
  | { tipo: 'novo'; codigo: string }
  | { tipo: 'erro'; codigo: string; motivo: string }

/**
 * O que fazer com um código lido:
 * - achou no cadastro → achou (mesmo que o dígito não bata: etiquetas internas não seguem EAN);
 * - não achou e parece EAN/UPC com dígito errado → erro (leitura falhou, bipar de novo);
 * - não achou → novo (perguntar qual insumo é).
 */
export function avaliarLeitura(indice: IndiceCodigos, bruto: string): ResultadoLeitura {
  const codigo = normalizarCodigo(bruto)
  if (codigo.length < 3) return { tipo: 'erro', codigo, motivo: 'Código muito curto. Bipe de novo.' }
  if (codigo.length > TAMANHO_MAX) return { tipo: 'erro', codigo: codigo.slice(0, 40), motivo: 'Código grande demais (não parece de produto).' }
  const reg = procurarCodigo(indice, codigo)
  if (reg) return { tipo: 'achou', codigo, reg }
  if (pareceGtin(codigo) && !gtinValido(codigo)) {
    return { tipo: 'erro', codigo, motivo: 'A leitura veio com erro (o último dígito não confere). Bipe de novo.' }
  }
  return { tipo: 'novo', codigo }
}

/** Busca de insumo por nome (sem acento, sem maiúscula). */
export const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function filtrarPorNome<T extends { nome: string }>(itens: T[], busca: string, limite = 30): T[] {
  const partes = semAcento(busca.trim()).split(/\s+/).filter(Boolean)
  const r = !partes.length ? itens : itens.filter((i) => { const n = semAcento(i.nome); return partes.every((p) => n.includes(p)) })
  return r.slice(0, limite)
}

/** Lê o fator digitado ("12", "0,5"). null se inválido. */
export function lerFator(txt: string): number | null {
  if (!txt.trim()) return 1
  const n = Number(txt.trim().replace(',', '.'))
  return Number.isFinite(n) && n > 0 && n <= 100000 ? n : null
}
