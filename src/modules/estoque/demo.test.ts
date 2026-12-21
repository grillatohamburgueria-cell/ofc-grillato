import { describe, expect, it } from 'vitest'
import { criarDemoEstoque } from './demo'
import { cmvRealTeorico } from './regras'

describe('dados de exemplo', () => {
  it('são coerentes: o desperdício escondido aparece como CMV real acima do teórico', () => {
    const d = criarDemoEstoque()
    const c = d.contagens.filter((x) => x.status === 'confirmada').sort((a, b) => a.finalizadaEm!.localeCompare(b.finalizadaEm!))
    expect(c.length).toBeGreaterThanOrEqual(2)
    const foto = (id: string, em: string) => ({ em, itens: new Map(d.itensContagem.get(id)!.map((i) => [i.insumoId, { qtd: i.contado!, fator: i.fator, custo: i.custo }])) })
    const r = cmvRealTeorico(foto(c[c.length - 2].id, c[c.length - 2].finalizadaEm!), foto(c[c.length - 1].id, c[c.length - 1].finalizadaEm!), d.movimentos)
    expect(r.diferenca).toBeGreaterThan(0)
    expect(r.linhas.find((l) => l.insumoId === 'di-blend')!.diferenca!).toBeGreaterThan(0)
    expect(r.diferencaPct!).toBeLessThan(0.2)
  })
})
