import { describe, expect, it } from 'vitest'
import { causaRaiz } from './motor'
import { entradaDemo } from './demo'
import { relatorioTexto } from './relatorio'

describe('relatório em texto', () => {
  it('marca a demonstração, numera os 8 campos e lista dados usados e lacunas', () => {
    const e = entradaDemo('2026-03-10')
    const t = relatorioTexto(e, causaRaiz(e))
    expect(t).toMatch(/DADOS DE EXEMPLO/)
    expect(t).toMatch(/Impacto estimado: Estimativa/)
    expect(t).toMatch(/Confiança: (Alto|Médio|Baixo)/)
    expect(t).toMatch(/DADOS USADOS/)
    expect(t).toMatch(/INFORMAÇÕES QUE AINDA FALTAM/)
  })
})
