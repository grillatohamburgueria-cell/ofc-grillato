// Integração com o Foody Delivery: leitura dos avisos recebidos e vínculo dos entregadores.
// Só o gestor usa (foody_eventos e foody_entregadores são bloqueados para a cozinha).
// Sem a migração 20261221110000 aplicada, a tela avisa e não grava nada.
import type { SupabaseClient } from '@supabase/supabase-js'
import { isDemo } from '../../lib/demo'
import { supabase } from '../../lib/supabase'
import { faltaMigracao, type Motoboy } from './api'

const db = supabase as unknown as SupabaseClient

export const MIGRACAO_FOODY = '20261221110000_foody_delivery.sql'
/** Endereço que o dono cola no Foody (Menu → Minha conta → APIs e Hooks → Criar gatilho). */
export const URL_WEBHOOK = 'https://xyyhydygqxvzqwoyllaj.supabase.co/functions/v1/webhook-foody'

export type EventoFoodyLinha = {
  id: string
  recebidoEm: string
  eventoEm: string | null
  tipo: string | null
  status: string
  pedidoDisplay: string | null
  pedidoExterno: string | null
  numeroPedido: string | null
  entregador: string | null
  resultado: string | null
  distanciaKm: number | null
  bairro: string | null
  payload: unknown
}
export type SemVinculo = { nome: string; idFoody: string | null; avisos: number; ultimo: string }
export type VinculoFoody = { id: string; nomeFoody: string; colaboradorId: string }

export type PainelFoody = {
  origem: 'demo' | 'banco' | 'sem_migracao'
  ultimo: string | null
  hoje: number
  eventos: EventoFoodyLinha[]
  semVinculo: SemVinculo[]
  vinculos: VinculoFoody[]
  motoboys: Motoboy[]
}

export const NOME_STATUS: Record<string, string> = {
  pendente: 'Aguardando', aceito: 'Entregador aceitou', coletado: 'Saiu para entrega', entregue: 'Entregue', cancelado: 'Cancelada', outro: 'Outro aviso',
}
export const NOME_RESULTADO: Record<string, string> = {
  criada: 'Entrega lançada',
  atualizada: 'Entrega atualizada',
  completou_manual: 'Completou entrega marcada à mão',
  entregador_sem_vinculo: 'Falta vincular o entregador',
  sem_pedido: 'Aviso sem número de pedido',
  so_registro: 'Só registrado',
  removida_cancelada: 'Entrega cancelada removida',
  cancelado_sem_efeito: 'Cancelamento (nada a mudar)',
  duplicado_concorrente: 'Repetido',
  erro_aplicar: 'Erro ao lançar',
}

// ───────────── Demo ─────────────

function eventosDemo(): EventoFoodyLinha[] {
  const agora = Date.now()
  const base = [
    { tipo: 'ORDER_DELIVERED', status: 'entregue', entregador: 'Teo Exemplo', resultado: 'atualizada', min: 8 },
    { tipo: 'ORDER_PICKED', status: 'coletado', entregador: 'Teo Exemplo', resultado: 'criada', min: 25 },
    { tipo: 'ORDER_DELIVERED', status: 'entregue', entregador: 'Carlos Exemplo', resultado: 'entregador_sem_vinculo', min: 40 },
    { tipo: 'ACCEPTED', status: 'aceito', entregador: 'Rapidas Exemplo', resultado: 'criada', min: 55 },
    { tipo: 'CANCELLED', status: 'cancelado', entregador: null, resultado: 'cancelado_sem_efeito', min: 70 },
  ]
  return base.map((b, i) => {
    const quando = new Date(agora - b.min * 60_000).toISOString()
    return {
      id: `demo-fe-${i}`, recebidoEm: quando, eventoEm: quando, tipo: b.tipo, status: b.status, pedidoDisplay: String(1201 + i), pedidoExterno: `exemplo-${i}`,
      numeroPedido: i === 2 ? null : `EX-${2000 + i}`, entregador: b.entregador, resultado: b.resultado, distanciaKm: 2.5 + i, bairro: 'Centro',
      payload: {
        orderId: `exemplo-${i}`, orderDisplayId: String(1201 + i), event: { type: b.tipo, datetime: quando }, customerName: '[removido]',
        deliveryPerson: b.entregador ? { id: `mb-${i}`, name: b.entregador, phone: '[removido]' } : undefined,
        deliveryAddress: { street: '[removido]', number: '[removido]', district: 'Centro', city: 'Cidade Exemplo' },
      },
    }
  })
}
let demoVinculos: VinculoFoody[] = [{ id: 'demo-v1', nomeFoody: 'Teo Exemplo', colaboradorId: 'demo-3' }]
const MOTOBOYS_DEMO: Motoboy[] = [
  { id: 'demo-3', nome: 'Téo Exemplo', chavePix: null, ativo: true },
  { id: 'demo-ent-2', nome: 'Entregas Rápidas (exemplo)', chavePix: null, ativo: true },
]

// ───────────── Leitura ─────────────

type Linha = {
  id: string; recebido_em: string; evento_em: string | null; tipo_evento: string | null; status: string; pedido_display: string | null; pedido_externo: string | null
  numero_pedido: string | null; entregador_nome: string | null; entregador_id_foody: string | null; resultado: string | null; distancia_km: number | string | null
  bairro: string | null; payload: unknown
}

const inicioDoDia = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString() }

export async function carregarPainel(): Promise<PainelFoody> {
  if (isDemo()) {
    const eventos = eventosDemo()
    const vinculados = new Set(demoVinculos.map((v) => v.nomeFoody.toLowerCase()))
    return {
      origem: 'demo', ultimo: eventos[0].recebidoEm, hoje: eventos.length, eventos,
      semVinculo: eventos.filter((e) => e.resultado === 'entregador_sem_vinculo' && e.entregador && !vinculados.has(e.entregador.toLowerCase()))
        .map((e) => ({ nome: e.entregador!, idFoody: null, avisos: 1, ultimo: e.recebidoEm })),
      vinculos: demoVinculos, motoboys: MOTOBOYS_DEMO,
    }
  }
  const [ev, hoje, sem, vin, col] = await Promise.all([
    db.from('foody_eventos').select('id, recebido_em, evento_em, tipo_evento, status, pedido_display, pedido_externo, numero_pedido, entregador_nome, entregador_id_foody, resultado, distancia_km, bairro, payload')
      .order('recebido_em', { ascending: false }).limit(50),
    db.from('foody_eventos').select('id', { count: 'exact', head: true }).gte('recebido_em', inicioDoDia()),
    db.from('foody_eventos').select('entregador_nome, entregador_id_foody, recebido_em').eq('resultado', 'entregador_sem_vinculo')
      .order('recebido_em', { ascending: false }).limit(1000),
    db.from('foody_entregadores').select('id, nome_foody, colaborador_id').order('nome_foody'),
    supabase.from('colaboradores').select('id, nome, chave_pix, ativo, vinculo, funcao').order('nome'),
  ])
  if (faltaMigracao(ev.error) || faltaMigracao(vin.error)) {
    return { origem: 'sem_migracao', ultimo: null, hoje: 0, eventos: [], semVinculo: [], vinculos: [], motoboys: [] }
  }
  for (const r of [ev, hoje, sem, vin, col]) if (r.error) throw new Error(r.error.message)
  const linhas = (ev.data ?? []) as Linha[]
  const vinculos = ((vin.data ?? []) as { id: string; nome_foody: string; colaborador_id: string }[]).map((v) => ({ id: v.id, nomeFoody: v.nome_foody, colaboradorId: v.colaborador_id }))
  const jaVinculado = new Set(vinculos.map((v) => normNome(v.nomeFoody)))
  const grupos = new Map<string, SemVinculo>()
  for (const r of (sem.data ?? []) as { entregador_nome: string | null; entregador_id_foody: string | null; recebido_em: string }[]) {
    if (!r.entregador_nome) continue
    const k = normNome(r.entregador_nome)
    if (jaVinculado.has(k)) continue
    const g = grupos.get(k)
    if (g) g.avisos++
    else grupos.set(k, { nome: r.entregador_nome, idFoody: r.entregador_id_foody, avisos: 1, ultimo: r.recebido_em })
  }
  return {
    origem: 'banco',
    ultimo: linhas[0]?.recebido_em ?? null,
    hoje: hoje.count ?? 0,
    eventos: linhas.map((r) => ({
      id: r.id, recebidoEm: r.recebido_em, eventoEm: r.evento_em, tipo: r.tipo_evento, status: r.status, pedidoDisplay: r.pedido_display, pedidoExterno: r.pedido_externo,
      numeroPedido: r.numero_pedido, entregador: r.entregador_nome, resultado: r.resultado, distanciaKm: r.distancia_km == null ? null : Number(r.distancia_km), bairro: r.bairro,
      payload: r.payload,
    })),
    semVinculo: [...grupos.values()],
    vinculos,
    motoboys: (col.data ?? [])
      .filter((c) => c.vinculo === 'motoboy' || /motoboy|entreg/i.test(c.funcao ?? ''))
      .map((c) => ({ id: c.id, nome: c.nome, chavePix: c.chave_pix, ativo: c.ativo })),
  }
}

/** Mesma regra do banco (fn_foody_norm): sem acento, minúsculo, espaços simples. */
export function normNome(s: string | null | undefined): string {
  return (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

// ───────────── Gravação (gestor) ─────────────

/** Liga o nome do Foody a um colaborador. O banco lança na hora as entregas que estavam esperando esse vínculo. */
export async function vincular(nomeFoody: string, idFoody: string | null, colaboradorId: string): Promise<void> {
  const nome = nomeFoody.trim().slice(0, 80)
  if (!nome || !colaboradorId) throw new Error('Escolha o colaborador.')
  if (isDemo()) {
    demoVinculos = [...demoVinculos.filter((v) => normNome(v.nomeFoody) !== normNome(nome)), { id: `demo-v-${Date.now()}`, nomeFoody: nome, colaboradorId }]
    return
  }
  const r = await db.from('foody_entregadores').upsert({ nome_foody: nome, entregador_id_foody: idFoody, colaborador_id: colaboradorId }, { onConflict: 'nome_norm' }).select('id')
  if (r.error) throw new Error(r.error.message)
}

export async function desvincular(id: string): Promise<void> {
  if (isDemo()) { demoVinculos = demoVinculos.filter((v) => v.id !== id); return }
  const r = await db.from('foody_entregadores').delete().eq('id', id).select('id')
  if (r.error) throw new Error(r.error.message)
}
