// Leitura e gravação dos códigos de barras dos insumos.
// Tabela insumo_codigos (um insumo pode ter vários códigos: marcas e embalagens
// diferentes) + campos antigos insumos.codigo_barras / insumos.ean13.
// A coluna `fator` vem da migração 20261221100000; antes dela, tudo vale 1.
import type { TablesInsert } from '../database.types'
import { isDemo } from '../demo'
import { supabase } from '../supabase'
import { criarIndice, type CodigoInsumo, type IndiceCodigos } from './busca'
import { codigosDemo, gravarCodigosDemo, salvarCodigoDemo } from './demo'
import { normalizarCodigo, tipoDoCodigo } from './ean'

type Erro = { code?: string; message: string } | null

const colunaFalta = (e: Erro) => !!e && (e.code === '42703' || /column .*fator/i.test(e.message))

type LinhaMapa = { codigo: string; insumo_id: string; fator?: number | null; descricao_embalagem: string | null }

export async function carregarCodigos(): Promise<IndiceCodigos> {
  if (isDemo()) return criarIndice(codigosDemo())
  const comFator = await supabase.from('insumo_codigos').select('codigo, insumo_id, fator, descricao_embalagem')
  let mapa: { data: LinhaMapa[] | null; error: Erro } = comFator
  if (colunaFalta(mapa.error)) mapa = await supabase.from('insumo_codigos').select('codigo, insumo_id, descricao_embalagem')
  if (mapa.error) throw new Error(`Não deu para ler os códigos de barras: ${mapa.error.message}`)
  const ins = await supabase.from('insumos').select('id, codigo_barras, ean13').or('codigo_barras.not.is.null,ean13.not.is.null')
  if (ins.error) throw new Error(`Não deu para ler os códigos dos insumos: ${ins.error.message}`)
  const regs: CodigoInsumo[] = []
  for (const i of ins.data ?? []) {
    for (const c of [i.codigo_barras, i.ean13]) if (c) regs.push({ codigo: c, insumoId: i.id, fator: 1, descricao: null, origem: 'cadastro' })
  }
  for (const m of mapa.data ?? []) {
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
  const linha: TablesInsert<'insumo_codigos'> = {
    codigo, insumo_id: p.insumoId, tipo: tipoDoCodigo(codigo), origem: 'leitor', descricao_embalagem: reg.descricao, fator: p.fator,
  }
  let r = await supabase.from('insumo_codigos').insert(linha)
  if (colunaFalta(r.error)) {
    if (p.fator !== 1) throw new Error('O banco ainda não guarda a quantidade por código (falta a migração 20261221100000). Salve com 1 ou peça ao gestor.')
    delete linha.fator
    r = await supabase.from('insumo_codigos').insert(linha)
  }
  if (r.error?.code === '23505') throw new CodigoJaUsado('Este código já está ligado a um insumo. Feche e bipe de novo.')
  if (r.error?.code === '42501') throw new Error('Seu usuário não tem permissão para cadastrar códigos. Peça ao gestor.')
  if (r.error) throw new Error(`Não deu para salvar o código: ${r.error.message}`)
  return { ...reg, fator: 'fator' in linha ? p.fator : 1 }
}

// ───────────── Cadastro de códigos (tela Estoque → Códigos de barras) ─────────────

export type CodigoCadastrado = {
  id: string
  codigo: string
  insumoId: string
  fator: number
  descricao: string | null
  /** 'leitor' (bipado numa tela), 'manual', 'nf'… como gravado no banco. */
  origem: string
  /** Usuário que cadastrou (id do login). null = rotina do sistema ou cadastro antigo. */
  criadoPor: string | null
  criadoEm: string
}

const ID_DEMO = 'demo-cod-'

/** Lista os códigos ligados a insumos (tabela insumo_codigos), mais novos primeiro. */
export async function listarCodigosCadastrados(): Promise<CodigoCadastrado[]> {
  if (isDemo()) {
    return codigosDemo().filter((c) => c.origem === 'mapa').map((c, i) => ({
      id: `${ID_DEMO}${c.codigo}`, codigo: c.codigo, insumoId: c.insumoId, fator: c.fator, descricao: c.descricao,
      origem: 'exemplo', criadoPor: null, criadoEm: new Date(Date.UTC(2026, 11, 1 + (i % 20), 12)).toISOString(),
    })).reverse()
  }
  const out: CodigoCadastrado[] = []
  for (let de = 0; ; de += 1000) {
    const r = await supabase.from('insumo_codigos')
      .select('id, codigo, insumo_id, fator, descricao_embalagem, origem, created_by, criado_em')
      .order('criado_em', { ascending: false }).order('id').range(de, de + 999)
    if (r.error) throw new Error(`Não deu para ler os códigos de barras: ${r.error.message}`)
    for (const l of r.data) {
      out.push({
        id: l.id, codigo: l.codigo, insumoId: l.insumo_id, fator: l.fator == null ? 1 : Number(l.fator), descricao: l.descricao_embalagem,
        origem: l.origem, criadoPor: l.created_by, criadoEm: l.criado_em,
      })
    }
    if (r.data.length < 1000) return out
  }
}

const SEM_PERMISSAO = 'Só o gestor pode corrigir ou apagar códigos. Peça a ele.'

/** Gestor: troca o insumo, a quantidade por código (fator) ou a embalagem de um código já cadastrado. */
export async function corrigirCodigo(id: string, p: { insumoId: string; fator: number; descricao: string | null }): Promise<void> {
  const descricao = p.descricao?.trim().slice(0, 80) || null
  if (!(p.fator > 0 && Number.isFinite(p.fator))) throw new Error('Quantidade inválida. Use um número maior que zero.')
  if (isDemo()) {
    gravarCodigosDemo(codigosDemo().map((c) => (c.origem === 'mapa' && `${ID_DEMO}${c.codigo}` === id ? { ...c, insumoId: p.insumoId, fator: p.fator, descricao } : c)))
    return
  }
  const r = await supabase.from('insumo_codigos').update({ insumo_id: p.insumoId, fator: p.fator, descricao_embalagem: descricao }).eq('id', id).select('id')
  if (r.error?.code === '42501') throw new Error(SEM_PERMISSAO)
  if (r.error) throw new Error(`Não deu para salvar a correção: ${r.error.message}`)
  // Sem linha de volta: as regras do banco esconderam a linha (sem permissão) ou ela já foi apagada.
  if (!r.data.length) throw new Error(`${SEM_PERMISSAO} (ou o código já foi apagado: atualize a página)`)
}

/** Gestor: apaga a ligação do código. Na próxima leitura, o sistema pergunta de novo qual insumo é. */
export async function apagarCodigo(id: string): Promise<void> {
  if (isDemo()) {
    gravarCodigosDemo(codigosDemo().filter((c) => !(c.origem === 'mapa' && `${ID_DEMO}${c.codigo}` === id)))
    return
  }
  const r = await supabase.from('insumo_codigos').delete().eq('id', id).select('id')
  if (r.error?.code === '42501') throw new Error(SEM_PERMISSAO)
  if (r.error) throw new Error(`Não deu para apagar o código: ${r.error.message}`)
  if (!r.data.length) throw new Error(`${SEM_PERMISSAO} (ou o código já foi apagado: atualize a página)`)
}
