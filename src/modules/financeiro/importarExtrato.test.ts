import { describe, expect, it } from 'vitest'
import { dataBR, lerArquivo, lerCsv, lerOfx, numeroBR } from './importarExtrato'

describe('números e datas', () => {
  it('lê formatos brasileiros e internacionais', () => {
    expect(numeroBR('1.234,56')).toBe(1234.56)
    expect(numeroBR('-1.234,56')).toBe(-1234.56)
    expect(numeroBR('R$ 10,00')).toBe(10)
    expect(numeroBR('(10,00)')).toBe(-10)
    expect(numeroBR('1,234.5')).toBe(1234.5)
    expect(numeroBR('50,00-')).toBe(-50)
    expect(numeroBR('')).toBeNull()
  })
  it('normaliza datas', () => {
    expect(dataBR('20/12/2026')).toBe('2026-12-20')
    expect(dataBR('5/1/26')).toBe('2026-01-05')
    expect(dataBR('2026-12-20T10:00')).toBe('2026-12-20')
    expect(dataBR('20261220120000[-3:BRT]')).toBe('2026-12-20')
  })
})

describe('OFX', () => {
  const ofx = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261216000000[-3:BRT]<TRNAMT>1298.40<FITID>abc1<MEMO>Repasse iFood</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261216<TRNAMT>-1298.40<FITID>abc2<NAME>Pix enviado<MEMO>Conta Exemplo</STMTTRN>
</BANKTRANLIST><LEDGERBAL><BALAMT>12.30<DTASOF>20261220</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`
  it('lê movimentos, FITID e saldo', () => {
    const r = lerOfx(ofx)
    expect(r.movimentos).toEqual([
      { idExterno: 'ofx:abc1', data: '2026-12-16', valor: 1298.4, descricao: 'Repasse iFood' },
      { idExterno: 'ofx:abc2', data: '2026-12-16', valor: -1298.4, descricao: 'Pix enviado | Conta Exemplo' },
    ])
    expect(r.saldoFinal).toBe(12.3)
    expect(lerArquivo('extrato.txt', ofx).formato).toBe('OFX')
  })
})

describe('CSV', () => {
  it('coluna única de valor com ; e títulos antes do cabeçalho', () => {
    const csv = `Extrato da conta\nPeríodo: 01/12/2026 a 20/12/2026\nData;Descrição;Valor;Saldo\n16/12/2026;Repasse iFood;1.298,40;1.310,70\n16/12/2026;Pix enviado;-1.298,40;12,30\n`
    const r = lerCsv(csv)
    expect(r.movimentos.map((m) => [m.data, m.descricao, m.valor])).toEqual([
      ['2026-12-16', 'Repasse iFood', 1298.4],
      ['2026-12-16', 'Pix enviado', -1298.4],
    ])
    expect(r.saldoFinal).toBe(12.3)
  })
  it('colunas separadas de crédito e débito', () => {
    const csv = `data,historico,credito,debito\n2026-12-01,"Venda, cartão",100.00,\n2026-12-02,Tarifa,,5.90\n`
    expect(lerCsv(csv).movimentos.map((m) => m.valor)).toEqual([100, -5.9])
  })
  it('dois lançamentos iguais no mesmo dia ganham ids diferentes e estáveis', () => {
    const csv = `Data;Descrição;Valor\n01/12/2026;Pix;50,00\n01/12/2026;Pix;50,00\n`
    const a = lerCsv(csv).movimentos.map((m) => m.idExterno)
    const b = lerCsv(csv).movimentos.map((m) => m.idExterno)
    expect(new Set(a).size).toBe(2)
    expect(a).toEqual(b)
  })
})

describe('CSV com valores sempre positivos (formato iFood Pago)', () => {
  it('descobre a direção pela descrição e junta a categoria', () => {
    const csv = `\uFEFF"data da transação","descrição","valor","categoria"
"2026-12-16","Pix enviado","100,00","Pix"
"2026-12-16","Taxa de antecipação","2,00","Antecipação"
"2026-12-16","Antecipação semanal","102,00","Repasse iFood"
"2026-12-10","Cashback por abertura de conta","10,00","Cashback por abertura de conta"
"2026-11-14","Pagamento de conta","50,00","Pagamento de conta"`
    const r = lerCsv(csv)
    expect(r.movimentos.map((m) => [m.descricao, m.valor])).toEqual([
      ['Pix enviado · Pix', -100],
      ['Taxa de antecipação · Antecipação', -2],
      ['Antecipação semanal · Repasse iFood', 102],
      ['Cashback por abertura de conta', 10],
      ['Pagamento de conta', -50],
    ])
  })
})
