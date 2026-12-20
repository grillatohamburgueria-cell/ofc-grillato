import { describe, expect, it } from 'vitest'
import { baseDemo, conferirDemo } from './demo'
import { agruparRepasses, fluxosDoPedido } from './regras'

describe('cenário de demonstração', () => {
  for (const hoje of ['2026-12-20', '2026-12-16', '2027-02-03']) {
    it(`fecha com o cenário (${hoje})`, () => {
      const c = conferirDemo(hoje)
      expect(c.pedidos30d).toBe(300)
      expect(c.bruto30d).toBeCloseTo(21400, 0)
      expect(c.taxaIfood30d!).toBeGreaterThan(0.265)
      expect(c.taxaIfood30d!).toBeLessThan(0.275)
      const b = baseDemo(hoje)
      const reps = agruparRepasses(b.pedidos.flatMap((p) => fluxosDoPedido(p, b.premissas)!), hoje, b.extrato)
      const atrasados = reps.filter((r) => r.status === 'atrasado')
      expect(atrasados).toHaveLength(1)
      expect(atrasados[0].canal).toBe('ifood')
      expect(atrasados[0].previsto).toBe(900)
      expect(reps.some((r) => r.status === 'divergente')).toBe(true)
    })
  }
})
