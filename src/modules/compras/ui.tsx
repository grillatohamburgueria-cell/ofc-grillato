// Peças compartilhadas pelas telas de Compras.
import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../lib/auth'
import { useAsync } from '../../lib/useAsync'
import { Badge, Empty, Notice } from '../../ui/components'
import { carregarBase } from './api'
import { comprasDosItens } from './regras'
import type { BaseCompras, Compra, Fornecedor, InsumoC, ItemNota, NotaEntrada, StatusPedido } from './tipos'

export type Indice = BaseCompras & {
  forn: Map<string, Fornecedor>
  ins: Map<string, InsumoC>
  nf: Map<string, NotaEntrada>
  itensPorNota: Map<string, ItemNota[]>
  compras: Compra[]
}

export function indexar(b: BaseCompras): Indice {
  const itensPorNota = new Map<string, ItemNota[]>()
  for (const i of b.itens) itensPorNota.set(i.nfId, [...(itensPorNota.get(i.nfId) ?? []), i])
  for (const l of itensPorNota.values()) l.sort((a, z) => (a.numItem ?? 0) - (z.numItem ?? 0))
  return {
    ...b,
    forn: new Map(b.fornecedores.map((f) => [f.id, f])),
    ins: new Map(b.insumos.map((i) => [i.id, i])),
    nf: new Map(b.notas.map((n) => [n.id, n])),
    itensPorNota,
    compras: comprasDosItens(b.notas, b.itens),
  }
}

/** Carrega a base do módulo e monta os índices. */
export function useBase() {
  const st = useAsync(carregarBase, [])
  const idx = useMemo(() => (st.data ? indexar(st.data) : null), [st.data])
  return { ...st, idx }
}

export const nomeForn = (idx: Indice, id: string | null | undefined) => (id ? idx.forn.get(id)?.nome ?? 'Fornecedor não encontrado' : 'Sem fornecedor identificado')

export function useGestor(): boolean {
  const { role } = useAuth()
  return role !== 'operador'
}

/** Telas só do gestor: a cozinha vê um aviso no lugar. */
export function SoGestor({ children }: { children: ReactNode }) {
  const gestor = useGestor()
  if (gestor) return <>{children}</>
  return (
    <Notice tone="info">
      Esta tela é do gestor. Para conferir uma entrega que chegou, use <Link to="/compras/recebimento">Recebimento</Link>.
    </Notice>
  )
}

export function MigracaoAviso({ o_que }: { o_que: string }) {
  return (
    <Empty>
      {o_que} ainda não estão disponíveis: o banco precisa de uma atualização (tabelas de pedidos e recebimento).
      Peça ao responsável pelo sistema para aplicar a migração <b>compras_pedidos_recebimento</b>. Nada foi gravado.
    </Empty>
  )
}

const ROTULO_NF: Record<string, [string, 'ok' | 'warn' | 'mute' | 'red' | 'blue']> = {
  commitada: ['No estoque', 'ok'], pendente: ['Falta ligar itens', 'warn'], descartada: ['Descartada', 'mute'], equipamento: ['Equipamento', 'blue'],
}
export function StatusNota({ status, pronta }: { status: string; pronta?: boolean }) {
  if (status === 'pendente' && pronta) return <Badge tone="blue">Pronta para dar entrada</Badge>
  const [t, tone] = ROTULO_NF[status] ?? [status, 'mute']
  return <Badge tone={tone}>{t}</Badge>
}

const ROTULO_PED: Record<StatusPedido, [string, 'ok' | 'warn' | 'mute' | 'red' | 'blue']> = {
  rascunho: ['Rascunho', 'mute'], enviado: ['Enviado', 'blue'], recebido_parcial: ['Recebido em parte', 'warn'], recebido: ['Recebido', 'ok'], cancelado: ['Cancelado', 'mute'],
}
export function StatusPedidoBadge({ status }: { status: StatusPedido }) {
  const [t, tone] = ROTULO_PED[status] ?? [status, 'mute']
  return <Badge tone={tone}>{t}</Badge>
}

const ORIGEM: Record<string, string> = { xml: 'XML', foto: 'Foto', nfce_qrcode: 'QR Code do cupom', dfe: 'Automática (SEFAZ)', painel: 'Manual' }
export const origemNota = (o: string | null) => (o ? ORIGEM[o] ?? o : '—')

/** Uma nota tem todos os itens resolvidos (ligados ou ignorados) e ao menos um ligado? */
export function notaPronta(itens: ItemNota[]): boolean {
  const validos = itens.filter((i) => i.statusMatch !== 'ignorado')
  return validos.length > 0 && validos.every((i) => i.insumoId && (i.qtdConvertida ?? 0) > 0)
}

/** Preço por unidade de uso, legível: R$/kg quando o uso é g, R$/L quando é ml. */
export function precoLegivel(precoUso: number | null, unidadeUso: string): string {
  if (precoUso == null) return '—'
  const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: v < 1 ? 4 : 2 })
  const u = unidadeUso.toLowerCase()
  if (u === 'g') return `${brl(precoUso * 1000)}/kg`
  if (u === 'ml') return `${brl(precoUso * 1000)}/L`
  return `${brl(precoUso)}/${unidadeUso}`
}

export const erroTexto = (e: unknown) => (e instanceof Error ? e.message : String(e))
