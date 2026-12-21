// DADOS DE EXEMPLO do fechamento de caixa (modo demonstração). Não são da Grillato.
import { addDays } from '../../lib/format'
import type { Forma, VendaDia } from './regras'

export type FechamentoDemo = {
  id: string; data: string; trocoInicial: number | null; dinheiroContado: number | null; status: 'aberto' | 'fechado'
  abertoPor: string | null; fechadoPor: string | null; fechadoEm: string | null; observacao: string | null
  conferidoPor: string | null; conferidoEm: string | null; notaGestor: string | null
}
export type MovDemo = { id: string; data: string; tipo: 'sangria' | 'suprimento'; valor: number; motivo: string | null; registradoPor: string | null; criadoEm: string }
export type EntradaBancoDemo = { id: string; data: string; valor: number; descricao: string }

function rnd(seed: number) {
  let s = seed % 2147483647
  if (s <= 0) s += 2147483646
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}
const seedDe = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return y * 10000 + m * 100 + dd }

const FORMAS: { forma: Forma; peso: number; canal: string }[] = [
  { forma: 'online_ifood', peso: 0.4, canal: 'ifood' },
  { forma: 'online_anotaai', peso: 0.15, canal: 'anotaai' },
  { forma: 'cartao_credito', peso: 0.13, canal: 'anotaai' },
  { forma: 'cartao_debito', peso: 0.1, canal: 'anotaai' },
  { forma: 'cartao_nao_informado', peso: 0.07, canal: 'anotaai' },
  { forma: 'dinheiro', peso: 0.13, canal: 'anotaai' },
  { forma: 'nao_informado', peso: 0.02, canal: 'anotaai' },
]

export function vendasDemo(data: string): VendaDia[] {
  const r = rnd(seedDe(data) * 7)
  const n = 14 + Math.floor(r() * 12)
  const out: VendaDia[] = []
  for (let i = 0; i < n; i++) {
    let x = r(), f = FORMAS[0]
    for (const c of FORMAS) { if (x < c.peso) { f = c; break } x -= c.peso }
    out.push({ id: `EX-${data}-${i}`, canal: f.canal, data, pagamentos: [{ forma: f.forma, valor: Math.round((35 + r() * 60) * 100) / 100 }] })
  }
  return out
}

/** Histórico de exemplo: dias passados fechados (um com falta, um com sobra), hoje aberto. */
export function baseCaixaDemo(hoje: string): { fechamentos: FechamentoDemo[]; movimentos: MovDemo[]; banco: EntradaBancoDemo[] } {
  const fechamentos: FechamentoDemo[] = []
  const movimentos: MovDemo[] = []
  const banco: EntradaBancoDemo[] = []
  for (let i = 14; i >= 1; i--) {
    const data = addDays(hoje, -i)
    const vendas = vendasDemo(data)
    const dinheiro = vendas.flatMap((v) => v.pagamentos).filter((p) => p.forma === 'dinheiro').reduce((s, p) => s + p.valor, 0)
    const sangria = i % 3 === 0 ? 60 : 0
    if (sangria) movimentos.push({ id: `demo-m-${i}`, data, tipo: 'sangria', valor: sangria, motivo: 'Pagamento motoboy (exemplo)', registradoPor: 'Ana (exemplo)', criadoEm: `${data}T23:00:00` })
    const ajuste = i === 4 ? -12.5 : i === 9 ? 5 : 0
    fechamentos.push({
      id: `demo-f-${i}`, data, trocoInicial: 100, dinheiroContado: i === 2 ? null : Math.round((100 + dinheiro - sangria + ajuste) * 100) / 100,
      status: i === 2 ? 'aberto' : 'fechado', abertoPor: 'Ana (exemplo)', fechadoPor: i === 2 ? null : 'Ana (exemplo)',
      fechadoEm: i === 2 ? null : `${data}T23:40:00`, observacao: i === 4 ? 'Faltou troco de um pedido (exemplo)' : null,
      conferidoPor: null, conferidoEm: null, notaGestor: null,
    })
    // Banco: maquininha cai no dia útil seguinte (exemplo, já descontada uma taxa de ~2%).
    const cartao = vendas.flatMap((v) => v.pagamentos).filter((p) => p.forma.startsWith('cartao_')).reduce((s, p) => s + p.valor, 0)
    const online = vendas.flatMap((v) => v.pagamentos).filter((p) => p.forma === 'online_anotaai').reduce((s, p) => s + p.valor, 0)
    const [y, m, d] = data.split('-').map(Number)
    const dt = new Date(y, m - 1, d); do { dt.setDate(dt.getDate() + 1) } while (dt.getDay() === 0 || dt.getDay() === 6)
    const cai = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
    if (cai < hoje && i !== 6) banco.push({ id: `demo-b-${i}`, data: cai, valor: Math.round(cartao * 0.98 * 100) / 100, descricao: 'CRÉDITO | RECEBIMENTO VENDAS (exemplo)' })
    const caiOnline = addDays(data, 1)
    if (caiOnline < hoje) banco.push({ id: `demo-o-${i}`, data: caiOnline, valor: Math.round(online * 0.97 * 100) / 100, descricao: 'TRANSFERÊNCIA RECEBIDA|IFOOD (exemplo)' })
  }
  return { fechamentos, movimentos, banco }
}
