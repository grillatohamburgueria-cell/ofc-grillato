import { describe, expect, it } from 'vitest'
import {
  acharLinhaNoTexto, dataParaFator, fatorParaData, formatarLinha, lerBoleto, modulo10, modulo11Bancario, modulo11Convenio,
  montarLinhaBancaria, montarLinhaConvenio, somenteDigitos,
} from './boleto'

// Todas as linhas abaixo são inventadas (montadas com DVs válidos). Nenhum dado real.
const REF = '2026-12-20'

describe('dígitos verificadores', () => {
  it('módulo 10 confere com o exemplo clássico do campo 1 (00190.00009)', () => {
    expect(modulo10('001900000')).toBe(9)
    expect(modulo10('0')).toBe(0)
    expect(modulo10('9')).toBe(1) // 9×2 = 18 → 1+8 = 9 → 10 − 9 = 1
  })
  it('módulo 11 bancário: 0, 10 e 11 viram 1', () => {
    // soma ponderada de "0" = 0 → resto 0 → 11 → 1
    expect(modulo11Bancario('0')).toBe(1)
    // "1": 1×2 = 2 → resto 2 → 9
    expect(modulo11Bancario('1')).toBe(9)
    // "5": 5×2 = 10 → resto 10 → 1 → vira 1
    expect(modulo11Bancario('5')).toBe(1)
  })
  it('módulo 11 de convênio: resto 0/1 → 0, resto 10 → 1', () => {
    expect(modulo11Convenio('0')).toBe(0)
    expect(modulo11Convenio('5')).toBe(1)
    expect(modulo11Convenio('1')).toBe(9)
  })
})

describe('fator de vencimento', () => {
  it('ciclo antigo: base 07/10/1997', () => {
    expect(fatorParaData(1000, '2000-08-01')).toBe('2000-07-03')
    expect(fatorParaData(9999, '2025-02-01')).toBe('2025-02-21')
  })
  it('ciclo novo: 22/02/2025 volta a ser 1000', () => {
    expect(fatorParaData(1000, '2025-03-01')).toBe('2025-02-22')
    expect(fatorParaData(1666, REF)).toBe('2026-12-20')
    expect(dataParaFator('2026-12-20')).toBe(1666)
    expect(dataParaFator('2025-02-21')).toBe(9999)
    expect(dataParaFator('2025-02-22')).toBe(1000)
  })
  it('escolhe o ciclo mais próximo da data de referência', () => {
    // 1001 = 04/07/2000 ou 23/02/2025; hoje está perto do ciclo novo.
    expect(fatorParaData(1001, REF)).toBe('2025-02-23')
    expect(fatorParaData(1001, '2000-07-10')).toBe('2000-07-04')
  })
  it('fator inválido vira null', () => {
    expect(fatorParaData(0, REF)).toBeNull()
    expect(fatorParaData(999, REF)).toBeNull()
  })
})

describe('boleto bancário (47 dígitos)', () => {
  const linha = montarLinhaBancaria('341', '2027-01-10', 1234.56, '1234567890123456789012345')

  it('lê valor, vencimento e banco', () => {
    expect(linha).toHaveLength(47)
    const r = lerBoleto(linha, REF)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.boleto.tipo).toBe('bancario')
    expect(r.boleto.valor).toBe(1234.56)
    expect(r.boleto.vencimento).toBe('2027-01-10')
    expect(r.boleto.banco).toBe('341')
    expect(r.boleto.codigoBarras).toHaveLength(44)
    expect(r.boleto.avisos).toEqual([])
  })
  it('aceita pontos e espaços (como vem impresso)', () => {
    const r = lerBoleto(formatarLinha(linha), REF)
    expect(r.ok && r.boleto.linha).toBe(linha)
  })
  it('aceita o código de barras de 44 dígitos e devolve a mesma linha', () => {
    const r = lerBoleto(linha, REF)
    if (!r.ok) throw new Error(r.erro)
    const r2 = lerBoleto(r.boleto.codigoBarras, REF)
    expect(r2.ok && r2.boleto.linha).toBe(linha)
    expect(r2.ok && r2.boleto.valor).toBe(1234.56)
  })
  it('vencimento no ciclo antigo continua certo', () => {
    const antiga = montarLinhaBancaria('001', '2024-05-15', 89.9, '9'.repeat(25))
    const r = lerBoleto(antiga, '2024-05-01')
    expect(r.ok && r.boleto.vencimento).toBe('2024-05-15')
  })
  it('valor zero e fator zero viram null com aviso (nunca zero escondido)', () => {
    const r = lerBoleto(montarLinhaBancaria('237', null, 0, '1'.repeat(25)), REF)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.boleto.valor).toBeNull()
    expect(r.boleto.vencimento).toBeNull()
    expect(r.boleto.avisos).toHaveLength(2)
  })
  it('dígito errado num campo aponta o campo', () => {
    const errada = linha.slice(0, 12) + ((Number(linha[12]) + 1) % 10) + linha.slice(13)
    const r = lerBoleto(errada, REF)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.erro).toMatch(/2º campo/)
  })
  it('valor adulterado é pego pelo DV geral', () => {
    const errada = linha.slice(0, 46) + ((Number(linha[46]) + 1) % 10)
    const r = lerBoleto(errada, REF)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.erro).toMatch(/verificador geral/)
  })
  it('tamanho errado explica quantos dígitos faltam ou sobram', () => {
    const r = lerBoleto(linha.slice(0, 40), REF)
    expect(!r.ok && r.erro).toMatch(/40 dígitos/)
    expect(lerBoleto('', REF).ok).toBe(false)
  })
})

describe('convênio / concessionária (48 dígitos)', () => {
  it('módulo 10 (identificador 6): lê valor e pede vencimento', () => {
    const linha = montarLinhaConvenio('3', '6', 287.43, '00051234567890123456789012345')
    expect(linha).toHaveLength(48)
    const r = lerBoleto(linha, REF)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.boleto.tipo).toBe('convenio')
    expect(r.boleto.valor).toBe(287.43)
    expect(r.boleto.vencimento).toBeNull()
    expect(r.boleto.segmento).toBe('3')
  })
  it('módulo 11 (identificador 8)', () => {
    const linha = montarLinhaConvenio('2', '8', 99.9, '12345678901234567890123456789')
    const r = lerBoleto(linha, REF)
    expect(r.ok && r.boleto.valor).toBe(99.9)
    // código de barras de 44 dígitos começando com 8 também funciona
    if (r.ok) expect(lerBoleto(r.boleto.codigoBarras, REF).ok).toBe(true)
  })
  it('identificador 7/9 não é valor em reais: devolve null com aviso', () => {
    const r = lerBoleto(montarLinhaConvenio('4', '7', 50, '1'.repeat(29)), REF)
    expect(r.ok && r.boleto.valor).toBeNull()
  })
  it('bloco errado aponta qual bloco', () => {
    const linha = montarLinhaConvenio('3', '6', 287.43, '00051234567890123456789012345')
    const errada = linha.slice(0, 26) + ((Number(linha[26]) + 1) % 10) + linha.slice(27)
    const r = lerBoleto(errada, REF)
    expect(!r.ok && r.erro).toMatch(/3º bloco/)
  })
  it('48 dígitos sem o 8 inicial é recusado', () => {
    expect(lerBoleto('1'.repeat(48), REF).ok).toBe(false)
  })
})

describe('achar a linha num texto de PDF', () => {
  it('acha a linha formatada no meio do texto', () => {
    const linha = montarLinhaBancaria('104', '2027-02-05', 450, '5'.repeat(25))
    const texto = `Beneficiário: Empresa Exemplo LTDA\nVencimento 05/02/2027\n${formatarLinha(linha)}\nValor R$ 450,00`
    const b = acharLinhaNoTexto(texto, REF)
    expect(b?.linha).toBe(linha)
    expect(b?.valor).toBe(450)
  })
  it('acha linha de convênio', () => {
    const linha = montarLinhaConvenio('3', '6', 120.5, '7'.repeat(29))
    expect(acharLinhaNoTexto(`Conta de luz ${formatarLinha(linha)} fim`, REF)?.valor).toBe(120.5)
  })
  it('sem linha válida devolve null', () => {
    expect(acharLinhaNoTexto('Nada aqui 123', REF)).toBeNull()
    expect(somenteDigitos('a1.2 3')).toBe('123')
  })
})
