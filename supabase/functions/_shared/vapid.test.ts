import { describe, expect, it } from 'vitest'
import { ASSUNTO_PADRAO, resolverChaves, type FontesVapid } from './vapid'
import { gerarChavesVapid, type ChavesVapid } from './webpush'

/** Banco de mentira com a mesma regra de fn_vapid_salvar: só grava se vazio, devolve o que ficou. */
function banco(inicial: ChavesVapid | null = null) {
  let linha = inicial
  let gravacoes = 0
  return {
    lerBanco: async () => linha,
    salvarBanco: async (c: ChavesVapid) => { gravacoes++; if (!linha) linha = c; return linha },
    get linha() { return linha },
    get gravacoes() { return gravacoes },
  }
}

describe('origem das chaves VAPID', () => {
  it('Secrets válidos têm prioridade e o banco nem é tocado', async () => {
    const par = await gerarChavesVapid()
    const b = banco()
    const r = await resolverChaves({ env: { ...par, assunto: 'mailto:dono@exemplo.com' }, ...b })
    expect(r?.origem).toBe('secrets')
    expect(r?.chaves.assunto).toBe('mailto:dono@exemplo.com')
    expect(b.gravacoes).toBe(0)
  })
  it('Secrets inválidos: erro, sem gerar outra por cima', async () => {
    const b = banco()
    const logs: string[] = []
    const r = await resolverChaves({ env: { publica: 'x', privada: 'y' }, ...b, log: (m) => logs.push(m) })
    expect(r).toBeNull()
    expect(b.gravacoes).toBe(0)
    expect(logs[0]).toMatch(/secrets/)
  })
  it('usa a linha do banco quando não há Secrets', async () => {
    const c = { ...(await gerarChavesVapid()), assunto: ASSUNTO_PADRAO }
    const b = banco(c)
    const r = await resolverChaves({ env: {}, ...b })
    expect(r).toEqual({ chaves: c, origem: 'banco' })
    expect(b.gravacoes).toBe(0)
  })
  it('primeira vez: gera, grava com o contato padrão e usa; na segunda reaproveita', async () => {
    const b = banco()
    const r1 = await resolverChaves({ env: {}, ...b })
    expect(r1?.origem).toBe('gerada')
    expect(r1?.chaves.assunto).toBe(ASSUNTO_PADRAO)
    expect(b.linha).toEqual(r1?.chaves)
    const r2 = await resolverChaves({ env: {}, ...b })
    expect(r2).toEqual({ chaves: r1!.chaves, origem: 'banco' })
    expect(b.gravacoes).toBe(1)
  })
  it('VAPID_SUBJECT válido é usado na chave gerada; inválido cai no padrão', async () => {
    expect((await resolverChaves({ env: { assunto: 'https://exemplo.com' }, ...banco() }))?.chaves.assunto).toBe('https://exemplo.com')
    expect((await resolverChaves({ env: { assunto: 'email-sem-mailto' }, ...banco() }))?.chaves.assunto).toBe(ASSUNTO_PADRAO)
  })
  it('duas execuções ao mesmo tempo: as duas usam o par que ficou no banco', async () => {
    let linha: ChavesVapid | null = null
    const f: Omit<FontesVapid, 'env'> = {
      lerBanco: async () => null, // as duas leram antes de alguém gravar
      salvarBanco: async (c) => { if (!linha) linha = c; return linha },
    }
    const [a, b] = await Promise.all([resolverChaves({ env: {}, ...f }), resolverChaves({ env: {}, ...f })])
    expect(a?.chaves.publica).toBe(b?.chaves.publica)
    expect([a?.origem, b?.origem].sort()).toEqual(['banco', 'gerada'])
  })
  it('falha ao gravar: não usa chave que não ficou guardada', async () => {
    const r = await resolverChaves({ env: {}, lerBanco: async () => null, salvarBanco: async () => null })
    expect(r).toBeNull()
  })
})
