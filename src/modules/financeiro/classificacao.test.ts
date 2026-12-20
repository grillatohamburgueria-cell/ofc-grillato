import { describe, expect, it } from 'vitest'
import { agrupar, chaveDe, normalizar, type Linha } from './classificacao'

const l = (id: string, descricao: string, valor: number, extra: Partial<Linha> = {}): Linha => ({
  id, data: '2026-11-10', descricao, valor, grupo: null, origem_classificacao: null, confirmado: false, categoria_pluggy: null, conta: 'Banco X', pessoal: false, par: false, ...extra,
})

describe('normalização e chave', () => {
  it('tira acento, números e pontuação', () => {
    expect(normalizar('Transferência ENVIADA pelo Pix|123 Fulano da Silva')).toBe('TRANSFERENCIA ENVIADA PELO PIX| FULANO DA SILVA'.replace('| ', '| ').replace(/\s+/g, ' '))
  })
  it('usa a contraparte depois do último |, 3 palavras', () => {
    expect(chaveDe('PAGAMENTO PIX|12345 FULANO DA SILVA SOUZA')).toBe('FULANO DA SILVA')
    expect(chaveDe('TRANSFERÊNCIA ENVIADA PELO PIX|FULANO DA SILV')).toBe('FULANO DA SILV')
    expect(chaveDe('COBRANCA DE CESTA DE RELACIONAMENTO')).toBe('COBRANCA DE CESTA')
  })
})

describe('agrupar', () => {
  it('separa entrada e saída da mesma contraparte e ordena pelo valor', () => {
    const itens = agrupar([
      l('1', 'PAGAMENTO PIX|1 FULANO DA SILVA', -50),
      l('2', 'PAGAMENTO PIX|2 FULANO DA SILVA', -70),
      l('3', 'RECEBIMENTO PIX|3 FULANO DA SILVA', 30),
      l('4', 'TARIFA BANCARIA', -5),
    ])
    expect(itens.map((i) => [i.sentido, i.chave, i.linhas.length, i.total])).toEqual([
      ['saida', 'FULANO DA SILVA', 2, -120],
      ['entrada', 'FULANO DA SILVA', 1, 30],
      ['saida', 'TARIFA BANCARIA', 1, -5],
    ])
  })
  it('status: confirmado, sugerido ou sem grupo', () => {
    const itens = agrupar([
      l('1', 'A|LOJA UM', -10, { grupo: 'insumos', confirmado: true }),
      l('2', 'A|LOJA DOIS', -10, { grupo: 'insumos', origem_classificacao: 'auto' }),
      l('3', 'A|LOJA TRES', -10),
    ])
    const st = Object.fromEntries(itens.map((i) => [i.chave, [i.status, i.sugestao]]))
    expect(st['LOJA UM']).toEqual(['confirmado', 'insumos'])
    expect(st['LOJA DOIS']).toEqual(['sugerido', 'insumos'])
    expect(st['LOJA TRES']).toEqual(['sem_grupo', null])
  })
})
