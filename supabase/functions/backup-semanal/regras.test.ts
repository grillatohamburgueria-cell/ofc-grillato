import { describe, expect, it } from 'vitest'
import { dataDoNome, escreverCopia, nomeArquivo, nomeValido, paraApagar } from './regras'

describe('nome do arquivo', () => {
  it('usa o horário de São Paulo', () => {
    expect(nomeArquivo(new Date('2026-12-20T07:20:00Z'))).toBe('copia-2026-12-20-0420.json.gz')
    expect(nomeArquivo(new Date('2026-12-21T01:05:00Z'), true)).toBe('copia-2026-12-20-2205-manual.json.gz')
  })
  it('valida nomes (evita caminho inventado no download)', () => {
    expect(nomeValido('copia-2026-12-20-0420.json.gz')).toBe(true)
    expect(nomeValido('copia-2026-12-20-0420-manual.json.gz')).toBe(true)
    expect(nomeValido('../copia-2026-12-20-0420.json.gz')).toBe(false)
    expect(nomeValido('outra/coisa.json.gz')).toBe(false)
    expect(nomeValido(42)).toBe(false)
    expect(dataDoNome('copia-2026-12-20-0420.json.gz')).toBe('20/12/2026 04:20')
  })
})

describe('retenção', () => {
  it('mantém as 8 mais novas e ignora arquivos estranhos', () => {
    const nomes = Array.from({ length: 11 }, (_, i) => `copia-2026-${String(i + 1).padStart(2, '0')}-01-0420.json.gz`)
    const r = paraApagar([...nomes, 'leia-me.txt'])
    expect(r).toEqual(['copia-2026-03-01-0420.json.gz', 'copia-2026-02-01-0420.json.gz', 'copia-2026-01-01-0420.json.gz'])
  })
  it('manuais não empurram as semanais: ficam só as 2 manuais mais novas', () => {
    const semanais = Array.from({ length: 8 }, (_, i) => `copia-2026-${String(i + 1).padStart(2, '0')}-01-0420.json.gz`)
    const manuais = ['copia-2026-09-02-1000-manual.json.gz', 'copia-2026-09-03-1000-manual.json.gz', 'copia-2026-09-04-1000-manual.json.gz']
    expect(paraApagar([...semanais, ...manuais])).toEqual(['copia-2026-09-02-1000-manual.json.gz'])
  })
  it('com poucas cópias não apaga nada', () => {
    expect(paraApagar(['copia-2026-01-01-0420.json.gz'])).toEqual([])
  })
})

describe('escrita da cópia', () => {
  it('gera JSON válido paginando cada tabela', async () => {
    const dados: Record<string, unknown[]> = { a: [{ id: 1 }, { id: 2 }, { id: 3 }], b: [], c: [{ id: 'x', txt: 'aspas "e" \\barra' }] }
    let texto = ''
    const contagem = await escreverCopia(
      async (t) => { texto += t },
      ['a', 'b', 'c'],
      async (t, off) => dados[t].slice(off, off + 2),
      '2026-12-20T07:20:00Z',
      2,
    )
    const j = JSON.parse(texto)
    expect(j.formato).toBe('grillato-backup-v1')
    expect(j.tabelas).toEqual(dados)
    expect(contagem).toEqual({ a: 3, b: 0, c: 1 })
    expect(j.contagem).toEqual(contagem)
    expect(j.omitidas).toContain('anotaai_eventos')
  })
})
