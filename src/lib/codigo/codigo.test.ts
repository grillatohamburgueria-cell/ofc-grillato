import { describe, expect, it } from 'vitest'
import { criarDetectorBipe, criarFiltroRepeticao, type AcaoBipe } from './bipe'
import { avaliarLeitura, criarIndice, filtrarPorNome, lerFator, procurarCodigo, type CodigoInsumo } from './busca'
import { CODIGOS_DEMO } from './demo'
import { comDigito, digitoVerificador, gtinValido, normalizarCodigo, pareceGtin, tipoDoCodigo, variantes } from './ean'

describe('EAN / UPC: dígito verificador', () => {
  it('calcula o dígito de códigos conhecidos', () => {
    expect(digitoVerificador('400638133393')).toBe(1) // EAN-13 4006381333931 (exemplo clássico)
    expect(digitoVerificador('9638507')).toBe(4) // EAN-8 96385074
    expect(digitoVerificador('03600029145')).toBe(2) // UPC-A 036000291452
    expect(digitoVerificador('1001234567890')).toBe(2) // GTIN-14 10012345678902
  })
  it('valida e recusa', () => {
    expect(gtinValido('4006381333931')).toBe(true)
    expect(gtinValido('4006381333932')).toBe(false)
    expect(gtinValido('96385074')).toBe(true)
    expect(gtinValido('036000291452')).toBe(true)
    expect(gtinValido('10012345678902')).toBe(true)
    expect(gtinValido('12345')).toBe(false) // tamanho que não é GTIN
    expect(gtinValido('ABC1234567890')).toBe(false)
  })
  it('limpa o que o leitor manda junto', () => {
    expect(normalizarCodigo(' 4006381333931\r\n')).toBe('4006381333931')
    expect(normalizarCodigo('\u0002ABC 123\u0003')).toBe('ABC123')
  })
  it('UPC-A e EAN-13 com zero são o mesmo produto', () => {
    expect(variantes('036000291452')).toEqual(['036000291452', '0036000291452'])
    expect(variantes('0036000291452')).toEqual(['0036000291452', '036000291452'])
    expect(variantes('ABC')).toEqual(['ABC'])
  })
  it('comDigito e tipo', () => {
    expect(comDigito('400638133393')).toBe('4006381333931')
    expect(pareceGtin('10000001')).toBe(true)
    expect(tipoDoCodigo('4006381333931')).toBe('ean')
    expect(tipoDoCodigo('PROD-77')).toBe('interno')
  })
  it('os códigos de exemplo são EAN-13 válidos com prefixo 200 (uso interno, não são produtos reais)', () => {
    for (const c of CODIGOS_DEMO.filter((x) => x.codigo.length === 13)) {
      expect(gtinValido(c.codigo)).toBe(true)
      expect(c.codigo.startsWith('200')).toBe(true)
    }
  })
})

// Simula teclas com intervalos (ms) e junta o resultado.
function digitar(det: ReturnType<typeof criarDetectorBipe>, texto: string, passo: number, inicio = 1000, fim: string | null = 'Enter') {
  const acoes: AcaoBipe[] = []
  let t = inicio
  for (const ch of texto) { acoes.push(det.tecla(ch, t)); t += passo }
  if (fim) acoes.push(det.tecla(fim, t))
  return { acoes, t }
}

describe('leitor de teclado (tempo entre teclas)', () => {
  it('rajada rápida + Enter = leitura; só a primeira tecla passa', () => {
    const det = criarDetectorBipe()
    const { acoes } = digitar(det, '7891234567895', 8)
    expect(acoes[0]).toEqual({ tipo: 'deixar' })
    expect(acoes.slice(1, -1).every((a) => a.tipo === 'segurar')).toBe(true)
    expect(acoes.at(-1)).toEqual({ tipo: 'leitura', codigo: '7891234567895', primeira: '7' })
  })
  it('aceita Tab no fim (alguns leitores) e Enter um pouco atrasado (Bluetooth)', () => {
    const det = criarDetectorBipe()
    expect(digitar(det, 'ABC123', 10, 1000, 'Tab').acoes.at(-1)).toMatchObject({ tipo: 'leitura', codigo: 'ABC123' })
    const r = digitar(det, '12345678', 10, 5000, null)
    expect(det.tecla('Enter', r.t + 120)).toMatchObject({ tipo: 'leitura', codigo: '12345678' })
  })
  it('pessoa digitando devagar não vira leitura', () => {
    const det = criarDetectorBipe()
    const { acoes } = digitar(det, '12345', 150)
    expect(acoes.every((a) => a.tipo === 'deixar' && !a.devolver)).toBe(true)
  })
  it('digitação rápida curta (2 teclas) devolve a tecla segurada no Enter', () => {
    const det = criarDetectorBipe()
    const { acoes } = digitar(det, '25', 30)
    expect(acoes[1]).toEqual({ tipo: 'segurar' })
    expect(acoes[2]).toEqual({ tipo: 'deixar', devolver: '5' })
  })
  it('rajada sem Enter expira e devolve as teclas seguradas', () => {
    const det = criarDetectorBipe()
    const { t } = digitar(det, 'abc', 20, 1000, null)
    expect(det.expirar(t)).toBeNull() // ainda pode vir o Enter
    expect(det.expirar(t + 400)).toBe('bc')
    expect(det.expirar(t + 800)).toBeNull()
  })
  it('tecla lenta depois de uma rajada devolve antes de seguir', () => {
    const det = criarDetectorBipe()
    det.tecla('a', 0); det.tecla('b', 20)
    expect(det.tecla('c', 400)).toEqual({ tipo: 'deixar', devolver: 'b' })
  })
  it('Backspace/setas cortam a rajada; Shift é ignorado', () => {
    const det = criarDetectorBipe()
    det.tecla('A', 0)
    expect(det.tecla('Shift', 5)).toEqual({ tipo: 'deixar' })
    expect(det.tecla('B', 10)).toEqual({ tipo: 'segurar' })
    expect(det.tecla('Backspace', 15)).toEqual({ tipo: 'deixar', devolver: 'B' })
  })
  it('curto demais (menos de 4) não é leitura', () => {
    const det = criarDetectorBipe()
    expect(digitar(det, '123', 5).acoes.at(-1)).toEqual({ tipo: 'deixar', devolver: '23' })
  })
})

describe('leitura repetida', () => {
  it('ignora o mesmo código dentro de 1,5 s', () => {
    const f = criarFiltroRepeticao(1500)
    expect(f('A', 0)).toBe(true)
    expect(f('A', 1000)).toBe(false)
    expect(f('B', 1100)).toBe(true)
    expect(f('A', 1200)).toBe(true)
    expect(f('A', 2800)).toBe(true)
  })
})

describe('procurar código', () => {
  const regs: CodigoInsumo[] = [
    { codigo: '4006381333931', insumoId: 'i1', fator: 1, descricao: null, origem: 'cadastro' },
    { codigo: '4006381333931', insumoId: 'i2', fator: 12, descricao: 'fardo', origem: 'mapa' },
    { codigo: '036000291452', insumoId: 'i3', fator: 1, descricao: null, origem: 'mapa' },
    { codigo: '10000001', insumoId: 'i4', fator: 0, descricao: null, origem: 'cadastro' },
    { codigo: ' ', insumoId: 'ix', fator: 1, descricao: null, origem: 'mapa' },
  ]
  const idx = criarIndice(regs)

  it('o mapa (insumo_codigos) vence o campo antigo do insumo', () => {
    expect(procurarCodigo(idx, '4006381333931')).toMatchObject({ insumoId: 'i2', fator: 12 })
  })
  it('acha UPC-A lido como EAN-13 (com zero)', () => {
    expect(procurarCodigo(idx, '0036000291452')?.insumoId).toBe('i3')
  })
  it('fator inválido vira 1 e código vazio é ignorado', () => {
    expect(procurarCodigo(idx, '10000001')?.fator).toBe(1)
    expect(idx.size).toBe(3)
  })
  it('avaliarLeitura: achou, novo, erro de dígito, etiqueta interna', () => {
    expect(avaliarLeitura(idx, '4006381333931\n')).toMatchObject({ tipo: 'achou', reg: { insumoId: 'i2' } })
    expect(avaliarLeitura(idx, '96385074')).toEqual({ tipo: 'novo', codigo: '96385074' })
    expect(avaliarLeitura(idx, '4006381333932').tipo).toBe('erro')
    // Etiqueta interna cadastrada: aceita mesmo sem seguir o dígito EAN.
    expect(avaliarLeitura(idx, '10000001').tipo).toBe('achou')
    expect(avaliarLeitura(idx, 'LOTE-ABC-9')).toEqual({ tipo: 'novo', codigo: 'LOTE-ABC-9' })
    expect(avaliarLeitura(idx, '12').tipo).toBe('erro')
    expect(avaliarLeitura(idx, 'x'.repeat(200)).tipo).toBe('erro')
  })
  it('busca por nome sem acento e por partes', () => {
    const itens = [{ nome: 'Pão brioche' }, { nome: 'Cebola roxa' }, { nome: 'Pão de forma' }]
    expect(filtrarPorNome(itens, 'pao').length).toBe(2)
    expect(filtrarPorNome(itens, 'pao bri')).toEqual([{ nome: 'Pão brioche' }])
    expect(filtrarPorNome(itens, '').length).toBe(3)
  })
  it('lê o fator digitado', () => {
    expect(lerFator('')).toBe(1)
    expect(lerFator('12')).toBe(12)
    expect(lerFator('0,5')).toBe(0.5)
    expect(lerFator('0')).toBeNull()
    expect(lerFator('abc')).toBeNull()
  })
})
