// Leitura e gravação dos códigos de barras dos insumos.
// Tabela insumo_codigos (um insumo pode ter vários códigos: marcas e embalagens
// diferentes) + campos antigos insumos.codigo_barras / insumos.ean13.
// A coluna `fator` vem da migração 20261221100000; antes dela, tudo vale 1.
import { isDemo } from '../demo'
import { supabase } from '../supabase'
import { criarIndice, type CodigoInsumo, type IndiceCodigos } from './busca'
import { CODIGOS_DEMO, lerCodigosDemoSalvos, salvarCodigoDemo } from './demo'
import { normalizarCodigo, tipoDoCodigo } from './ean'

type Erro = { code?: string; message: string } | null
type Resposta<T> = { data: T | null; error: Erro }
// A coluna nova (fator) ainda não está nos tipos gerados do banco: consulta sem tipo.
type Consulta = PromiseLike<Resposta<unknown[]>> & {
  not(c: string, op: string, v: null): Consulta
  or(f: string): Consulta
  eq(c: string, v: unknown): Consulta
}
type Tabela = {
  select(c: string): Consulta
  insert(v: Record<string, unknown>): PromiseLike<Resposta<null>>
}
const tabela = (nome: string) => (supabase as unknown as { from(t: string): Tabela }).from(nome)

const colunaFalta = (e: Erro) => !!e && (e.code === '42703' || /column .*fator/i.test(e.message))

type LinhaMapa = { codigo: string; insumo_id: string; fator?: number | string | null; descricao_embalagem: string | null }
type LinhaInsumo = { id: string; codigo_barras: string | null; ean13: string | null }

export async function carregarCodigos(): Promise<IndiceCodigos> {
  if (isDemo()) return criarIndice([...CODIGOS_DEMO, ...lerCodigosDemoSalvos()])
  let mapa = await tabela('insumo_codigos').select('codigo, insumo_id, fator, descricao_embalagem')
  if (colunaFalta(mapa.error)) mapa = await tabela('insumo_codigos').select('codigo, insumo_id, descricao_embalagem')
  if (mapa.error) throw new Error(`Não deu para ler os códigos de barras: ${mapa.error.message}`)
  const ins = await tabela('insumos').select('id, codigo_barras, ean13').or('codigo_barras.not.is.null,ean13.not.is.null')
  if (ins.error) throw new Error(`Não deu para ler os códigos dos insumos: ${ins.error.message}`)
  const regs: CodigoInsumo[] = []
  for (const i of (ins.data ?? []) as LinhaInsumo[]) {
    for (const c of [i.codigo_barras, i.ean13]) if (c) regs.push({ codigo: c, insumoId: i.id, fator: 1, descricao: null, origem: 'cadastro' })
  }
  for (const m of (mapa.data ?? []) as LinhaMapa[]) {
    regs.push({ codigo: m.codigo, insumoId: m.insumo_id, fator: m.fator == null ? 1 : Number(m.fator), descricao: m.descricao_embalagem, origem: 'mapa' })
  }
  return criarIndice(regs)
}

export class CodigoJaUsado extends Error {}

/** Liga um código novo a um insumo. Operador pode (bipa no recebimento); só gestor altera ou apaga depois. */
export async function salvarCodigo(p: { codigo: string; insumoId: string; fator: number; descricao: string | null }): Promise<CodigoInsumo> {
  const codigo = normalizarCodigo(p.codigo)
  const reg: CodigoInsumo = { codigo, insumoId: p.insumoId, fator: p.fator, descricao: p.descricao?.trim() || null, origem: 'mapa' }
  if (isDemo()) { salvarCodigoDemo(reg); return reg }
  const linha: Record<string, unknown> = {
    codigo, insumo_id: p.insumoId, tipo: tipoDoCodigo(codigo), origem: 'leitor', descricao_embalagem: reg.descricao, fator: p.fator,
  }
  let r = await tabela('insumo_codigos').insert(linha)
  if (colunaFalta(r.error)) {
    if (p.fator !== 1) throw new Error('O banco ainda não guarda a quantidade por código (falta a migração 20261221100000). Salve com 1 ou peça ao gestor.')
    delete linha.fator
    r = await tabela('insumo_codigos').insert(linha)
  }
  if (r.error?.code === '23505') throw new CodigoJaUsado('Este código já está ligado a um insumo. Feche e bipe de novo.')
  if (r.error?.code === '42501') throw new Error('Seu usuário não tem permissão para cadastrar códigos. Peça ao gestor.')
  if (r.error) throw new Error(`Não deu para salvar o código: ${r.error.message}`)
  return { ...reg, fator: 'fator' in linha ? p.fator : 1 }
}
