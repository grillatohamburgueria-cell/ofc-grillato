// Códigos de EXEMPLO para o modo demonstração. Inventados: usam o prefixo 200
// (faixa GS1 de uso interno de loja), então não são de nenhum produto real.
// Os insumos são os do cenário de exemplo (ids di-*/de-*).
import type { CodigoInsumo } from './busca'
import { comDigito } from './ean'

const ex = (base: string, insumoId: string, fator = 1, descricao: string | null = null): CodigoInsumo =>
  ({ codigo: comDigito(base), insumoId, fator, descricao, origem: 'mapa' })

export const CODIGOS_DEMO: CodigoInsumo[] = [
  ex('200000000001', 'di-pao', 1, 'Pacote com 12 (exemplo)'),
  ex('200000000002', 'di-cheddar', 1, 'Pacote 160 fatias (exemplo)'),
  ex('200000000003', 'di-refri', 1, 'Fardo com 12 latas (exemplo)'),
  ex('200000000004', 'di-refri', 1 / 12, 'Lata avulsa (exemplo)'),
  ex('200000000005', 'di-maionese', 1, 'Balde 1 kg (exemplo)'),
  ex('200000000006', 'di-batata', 2.5, 'Pacote 2,5 kg (exemplo)'),
  ex('200000000007', 'di-saco', 1, 'Fardo 500 un (exemplo)'),
  ex('200000000008', 'di-alface', 1, 'Caixa 1 kg (exemplo)'),
  ex('200000000009', 'de-bbq', 1, 'Galão 1 kg (exemplo)'),
  { codigo: '10000001', insumoId: 'di-oleo', fator: 1, descricao: 'Etiqueta interna (exemplo)', origem: 'cadastro' },
]

/** Códigos ligados durante a demonstração (somem ao fechar a aba). */
const KEY = 'gos-demo-codigos'
export function lerCodigosDemoSalvos(): CodigoInsumo[] {
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as CodigoInsumo[] } catch { return [] }
}
export function salvarCodigoDemo(c: CodigoInsumo) {
  try { sessionStorage.setItem(KEY, JSON.stringify([...lerCodigosDemoSalvos(), c])) } catch { /* sem sessionStorage: fica só na memória da tela */ }
}
