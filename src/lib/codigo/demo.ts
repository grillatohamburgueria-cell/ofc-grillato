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
/** Lista completa depois que o gestor corrige ou apaga um código na demonstração. */
const KEY_LISTA = 'gos-demo-codigos-lista'

function lerLista(k: string): CodigoInsumo[] | null {
  try { const v = sessionStorage.getItem(k); return v ? (JSON.parse(v) as CodigoInsumo[]) : null } catch { return null }
}
function gravarLista(k: string, l: CodigoInsumo[]) {
  try { sessionStorage.setItem(k, JSON.stringify(l)) } catch { /* sem sessionStorage: fica só na memória da tela */ }
}

export function lerCodigosDemoSalvos(): CodigoInsumo[] {
  return lerLista(KEY) ?? []
}
export function salvarCodigoDemo(c: CodigoInsumo) {
  const lista = lerLista(KEY_LISTA)
  if (lista) gravarLista(KEY_LISTA, [...lista, c])
  else gravarLista(KEY, [...lerCodigosDemoSalvos(), c])
}
/** Todos os códigos da demonstração, já com as correções feitas nesta aba. */
export function codigosDemo(): CodigoInsumo[] {
  return lerLista(KEY_LISTA) ?? [...CODIGOS_DEMO, ...lerCodigosDemoSalvos()]
}
/** Troca a lista inteira (correção ou exclusão na demonstração). */
export function gravarCodigosDemo(l: CodigoInsumo[]) {
  gravarLista(KEY_LISTA, l)
}
