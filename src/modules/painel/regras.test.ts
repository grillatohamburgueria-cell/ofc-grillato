import { describe, expect, it } from 'vitest'
import { janelaDia, nomeCanal, progressoChecklist, resumirPedidos, ultimaHora, type PedidoPainel } from './regras'

const p = (canal: string, status: string, h: number, m = 0, d = 21): PedidoPainel => ({ canal, status, data_pedido: new Date(2026, 11, d, h, m).toISOString() })

describe('painel da cozinha', () => {
  it('janela do dia de operação vai das 5h às 5h', () => {
    const j = janelaDia('2026-12-21')
    expect(new Date(j.de).getTime()).toBe(new Date(2026, 11, 21, 5).getTime())
    expect(new Date(j.ate).getTime()).toBe(new Date(2026, 11, 22, 5).getTime())
  })
  it('separa por canal, tira cancelados e ordena as horas pela virada', () => {
    const r = resumirPedidos([p('ifood', 'concluido', 19), p('ifood', 'concluido', 20), p('anotaai', 'concluido', 0, 30, 22), p('ifood', 'cancelado', 21)])
    expect(r.validos).toBe(3)
    expect(r.cancelados).toBe(1)
    expect(r.porCanal).toEqual([{ canal: 'iFood', n: 2 }, { canal: 'Anota Aí', n: 1 }])
    expect(r.porHora.map((x) => x.hora)).toEqual([19, 20, 0])
    expect(nomeCanal(null)).toBe('Sem canal')
  })
  it('conta a última hora', () => {
    const ps = [p('ifood', 'concluido', 20, 10), p('ifood', 'concluido', 20, 50), p('ifood', 'cancelado', 20, 55), p('ifood', 'concluido', 19, 0)]
    expect(ultimaHora(ps, new Date(2026, 11, 21, 21, 0))).toBe(2)
  })
  it('progresso do checklist por turno', () => {
    const r = progressoChecklist([{ id: 'a', turno: 'abertura' }, { id: 'b', turno: 'abertura' }, { id: 'c', turno: 'fechamento' }], new Set(['a']))
    expect(r).toEqual({ abertura: { feitos: 1, total: 2 }, fechamento: { feitos: 0, total: 1 } })
  })
})
