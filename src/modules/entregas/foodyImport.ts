// Gravação e leitura da importação do "Relatório detalhado" do Foody.
// - Migração 20261226020000_entregas_importar_foody.sql: fn_entregas_importar_foody, v_entregas_resumo,
//   config 'combustivel_entrega'.
// - Demo: tudo calculado no aparelho; nada é gravado.
import { isDemo } from '../../lib/demo'
import { addDays, today } from '../../lib/format'
import { supabase } from '../../lib/supabase'
import { faltaMigracao, type Origem } from './api'
import { COMBUSTIVEL_PADRAO, lerCombustivel, paraImportar, type Combustivel, type ItemFoody } from './foodyRelatorio'

export const MIGRACAO_IMPORT = '20261226020000_entregas_importar_foody.sql'

export type ResultadoImport = {
  importadas: number
  atualizadas: number
  ignoradas: number
  jaRegistradas: number
  periodoInicio: string | null
  periodoFim: string | null
}

type Erro = { code?: string; message?: string } | null
const faltaColuna = (e: Erro) => !!e && (e.code === '42703' || /column .* does not exist/i.test(e.message ?? ''))

// ───────────── Config de combustível ─────────────

let combustivelDemo: Combustivel = { ...COMBUSTIVEL_PADRAO }

export async function lerConfigCombustivel(): Promise<Combustivel> {
  if (isDemo()) return { ...combustivelDemo }
  const { data, error } = await supabase.from('configuracoes').select('valor').eq('chave', 'combustivel_entrega').maybeSingle()
  if (error && !faltaMigracao(error)) throw new Error(error.message)
  return lerCombustivel(data?.valor)
}

export async function salvarConfigCombustivel(c: Combustivel): Promise<void> {
  if (!(c.precoLitro > 0) || !(c.kmPorLitro > 0)) throw new Error('Informe o preço do litro e o km por litro (maiores que zero).')
  if (isDemo()) { combustivelDemo = { ...c }; return }
  const { error } = await supabase.from('configuracoes').upsert(
    { chave: 'combustivel_entrega', valor: { preco_litro: c.precoLitro, km_por_litro: c.kmPorLitro } },
    { onConflict: 'chave' },
  ).select('chave')
  if (error) throw new Error(error.message)
}

// ───────────── Gravar a importação ─────────────

export async function importarRelatorioFoody(itens: ItemFoody[]): Promise<ResultadoImport> {
  if (isDemo()) {
    const datas = itens.map((i) => i.data).filter((d): d is string => !!d).sort()
    return { importadas: itens.length, atualizadas: 0, ignoradas: 0, jaRegistradas: 0, periodoInicio: datas[0] ?? null, periodoFim: datas[datas.length - 1] ?? null }
  }
  const { data, error } = await supabase.rpc('fn_entregas_importar_foody', { p_itens: paraImportar(itens) })
  if (error) {
    if (faltaMigracao(error)) throw new Error(`Falta aplicar a atualização do banco ${MIGRACAO_IMPORT}. Nada foi gravado.`)
    throw new Error(error.message)
  }
  const r = (data ?? {}) as Record<string, unknown>
  const n = (v: unknown) => (v == null ? 0 : Number(v))
  return {
    importadas: n(r.importadas), atualizadas: n(r.atualizadas), ignoradas: n(r.ignoradas), jaRegistradas: n(r.ja_registradas),
    periodoInicio: (r.periodo_inicio as string | null) ?? null, periodoFim: (r.periodo_fim as string | null) ?? null,
  }
}

// ───────────── Ler o que já foi importado (histórico + filtros) ─────────────

export type FiltroImport = { ini: string; fim: string; entregador?: string | null }

export type DadosImport = {
  origem: Origem
  /** Entregas importadas do Foody no período, já no formato ItemFoody (para reaproveitar o resumo). */
  itens: ItemFoody[]
  /** Nomes de entregadores encontrados no período (para o filtro). */
  entregadores: string[]
  combustivel: Combustivel
}

type LinhaDB = {
  data: string; numero_pedido: string | null; canal: string | null; distancia_km: number | string | null
  taxa_cobrada: number | string | null; valor_pago: number | string | null; entregador_foody: string | null
  colaborador_id: string | null; entregue_em: string | null
}
const num = (v: number | string | null) => (v == null ? null : Number(v))

export async function carregarImportacoes(f: FiltroImport): Promise<DadosImport> {
  const combustivel = await lerConfigCombustivel().catch(() => ({ ...COMBUSTIVEL_PADRAO }))
  if (isDemo()) {
    const itens = importacoesDemo().filter((i) => i.data && i.data >= f.ini && i.data <= f.fim && (!f.entregador || i.entregador === f.entregador))
    return { origem: 'demo', itens, entregadores: nomesDe(importacoesDemo(), f), combustivel }
  }
  const [ent, colabs] = await Promise.all([
    supabase.from('entregas')
      .select('data, numero_pedido, canal, distancia_km, taxa_cobrada, valor_pago, entregador_foody, colaborador_id, entregue_em')
      .eq('origem', 'foody_relatorio').gte('data', f.ini).lte('data', f.fim).order('data').limit(5000),
    supabase.from('colaboradores').select('id, nome'),
  ])
  if (faltaMigracao(ent.error) || faltaColuna(ent.error)) {
    return { origem: 'sem_migracao', itens: [], entregadores: [], combustivel }
  }
  if (ent.error) throw new Error(ent.error.message)
  const nome = new Map<string, string>()
  for (const c of (colabs.data ?? []) as { id: string; nome: string }[]) nome.set(c.id, c.nome)
  const todos: ItemFoody[] = ((ent.data ?? []) as LinhaDB[]).map((r) => ({
    numeroPedido: r.numero_pedido,
    data: r.data,
    dataHoraIso: null,
    situacao: 'Finalizado',
    km: num(r.distancia_km),
    entregador: (r.colaborador_id ? nome.get(r.colaborador_id) : null) ?? r.entregador_foody ?? null,
    taxaEntregador: num(r.valor_pago),
    taxaCliente: num(r.taxa_cobrada),
    valorPedido: null,
    entregueEmIso: r.entregue_em,
    canal: r.canal,
  }))
  const itens = f.entregador ? todos.filter((i) => (i.entregador ?? 'Sem entregador') === f.entregador) : todos
  return { origem: 'banco', itens, entregadores: nomesDe(todos, { ...f, entregador: null }), combustivel }
}

function nomesDe(itens: ItemFoody[], f: FiltroImport): string[] {
  const set = new Set<string>()
  for (const i of itens) if (i.data && i.data >= f.ini && i.data <= f.fim) set.add(i.entregador?.trim() || 'Sem entregador')
  return [...set].sort((a, b) => a.localeCompare(b))
}

// ───────────── Demo (dados sintéticos, vários dias, 1–2 entregadores) ─────────────

const ENTREGADORES = ['Exemplo A', 'Exemplo B']
function rnd(seed: number) {
  let s = seed % 2147483647
  if (s <= 0) s += 2147483646
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

let demoCache: ItemFoody[] | null = null
export function importacoesDemo(hoje = today()): ItemFoody[] {
  if (demoCache) return demoCache
  const itens: ItemFoody[] = []
  let n = 700
  for (let i = 13; i >= 0; i--) {
    const data = addDays(hoje, -i)
    const [y, m, d] = data.split('-').map(Number)
    const dow = new Date(y, m - 1, d).getDay()
    const r = rnd(y * 10000 + m * 100 + d)
    const qtd = (dow === 5 || dow === 6 || dow === 0 ? 10 : 5) + Math.floor(r() * 3)
    for (let k = 0; k < qtd; k++) {
      const quem = r() < 0.6 ? ENTREGADORES[0] : ENTREGADORES[1]
      const km = Math.round((0.5 + r() * 6) * 100) / 100
      const taxaEnt = km <= 2 ? 0 : km <= 3 ? 4 : km <= 4.5 ? 6 : 8
      const taxaCli = r() < 0.2 ? 0 : Math.max(taxaEnt, Math.round((taxaEnt + r() * 6) * 100) / 100)
      const hora = 18 + Math.floor(r() * 5)
      const iso = `${data}T${String(hora).padStart(2, '0')}:${String(Math.floor(r() * 60)).padStart(2, '0')}:00-03:00`
      itens.push({
        numeroPedido: `EX-${++n}`, data, dataHoraIso: iso, situacao: 'Finalizado', km,
        entregador: quem, taxaEntregador: taxaEnt, taxaCliente: taxaCli, valorPedido: Math.round((30 + r() * 80) * 100) / 100,
        entregueEmIso: iso, canal: r() < 0.5 ? 'anotaai' : 'ifood',
      })
    }
  }
  demoCache = itens
  return itens
}
