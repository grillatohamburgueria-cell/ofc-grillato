// DADOS DE EXEMPLO do módulo Entregas (modo demonstração). Não são da Grillato.
// Nomes, bairros e valores inventados. Gerados a partir da data de hoje, sempre iguais para o mesmo dia.
import { addDays } from '../../lib/format'
import type { Entrega, RegraPagamento } from './regras'

export type Entregador = { id: string; nome: string }
export type PedidoEntrega = { numeroPedido: string; canal: string; criadoEm: string; bairro: string | null; taxaEntrega: number | null; distanciaKm: number | null }

export const ENTREGADORES_DEMO: Entregador[] = [
  { id: 'demo-3', nome: 'Téo Exemplo' },
  { id: 'demo-ent-2', nome: 'Entregas Rápidas (exemplo)' },
]

const BAIRROS = [
  { nome: 'Centro', km: 1.2, taxa: 4 },
  { nome: 'Vila Exemplo', km: 2.6, taxa: 5 },
  { nome: 'Jardim das Flores', km: 3.8, taxa: 6 },
  { nome: 'Parque Modelo', km: 5.1, taxa: 7 },
  { nome: 'Conjunto Teste', km: 7.4, taxa: 8 },
]

// Gerador determinístico (mesma sequência para o mesmo dia).
function rnd(seed: number) {
  let s = seed % 2147483647
  if (s <= 0) s += 2147483646
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

export function regrasDemo(hoje: string): RegraPagamento[] {
  return [
    { id: 'demo-r1', colaboradorId: 'demo-3', modo: 'fixo', diaria: 40, valorEntrega: 4, valorPadrao: null, faixasKm: [], bairros: [], vigenteDesde: addDays(hoje, -60), observacao: 'Diária + R$ 4 por entrega (exemplo)' },
    { id: 'demo-r2', colaboradorId: 'demo-ent-2', modo: 'km', diaria: 0, valorEntrega: null, valorPadrao: 12, faixasKm: [{ ateKm: 3, valor: 7 }, { ateKm: 6, valor: 9 }], bairros: [], vigenteDesde: addDays(hoje, -60), observacao: 'Por faixa de distância (exemplo)' },
  ]
}

export type BaseDemo = { pedidos: PedidoEntrega[]; entregas: Entrega[]; pagos: { id: string; colaboradorId: string; valor: number; status: 'aberto' | 'pago'; dataPrevista: string }[] }

export function baseDemo(hoje: string): BaseDemo {
  const pedidos: PedidoEntrega[] = []
  const entregas: Entrega[] = []
  let n = 1000
  for (let i = 20; i >= 0; i--) {
    const data = addDays(hoje, -i)
    const [y, m, d] = data.split('-').map(Number)
    const dow = new Date(y, m - 1, d).getDay()
    const r = rnd(y * 10000 + m * 100 + d)
    const qtd = (dow === 5 || dow === 6 || dow === 0 ? 12 : 6) + Math.floor(r() * 4)
    for (let k = 0; k < qtd; k++) {
      const b = BAIRROS[Math.floor(r() * BAIRROS.length)]
      const canal = r() < 0.55 ? 'ifood' : 'anotaai'
      const hora = 18 + Math.floor(r() * 5)
      const num = `EX-${++n}`
      const taxa = canal === 'anotaai' && r() < 0.25 ? 0 : b.taxa
      pedidos.push({ numeroPedido: num, canal, criadoEm: new Date(y, m - 1, d, hora, Math.floor(r() * 60)).toISOString(), bairro: b.nome, taxaEntrega: taxa, distanciaKm: Math.round((b.km + (r() - 0.5)) * 10) / 10 })
      // Hoje: parte dos pedidos ainda sem marcação (para mostrar a tela de marcar).
      if (i === 0 && k >= qtd / 2) continue
      const plataforma = canal === 'ifood' && r() < 0.4
      const colab = plataforma ? null : (dow === 5 || dow === 6 || dow === 0) && r() < 0.6 ? 'demo-3' : 'demo-ent-2'
      entregas.push({
        id: `demo-e-${num}`, data, numeroPedido: num, canal, quemEntregou: plataforma ? 'plataforma' : 'loja', colaboradorId: colab,
        bairro: b.nome, distanciaKm: pedidos[pedidos.length - 1].distanciaKm, taxaCobrada: taxa, valorPago: null, pagamentoId: null,
        // Parte das entregas chega sozinha pelo Foody Delivery (exemplo).
        ...(colab && k % 3 === 0 ? { origem: 'foody' as const, entregadorFoody: colab === 'demo-3' ? 'Teo Exemplo' : 'Rapidas Exemplo' } : { origem: 'manual' as const }),
      })
    }
  }
  return { pedidos, entregas, pagos: [] }
}
