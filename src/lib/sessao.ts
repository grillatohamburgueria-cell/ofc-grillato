// Higiene da sessão: sair limpando os dados guardados no navegador, sair por
// inatividade e saber se falta o código de duas etapas.
import type { Session } from '@supabase/supabase-js'
import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { CHAVE_TENTATIVAS } from './tentativas'
import { MINUTOS_INATIVIDADE, SEGUNDOS_AVISO } from './seguranca.config'

// ───────────── Limpeza ─────────────

export const CHAVE_ATIVIDADE = 'gos-ultima-atividade'
export const CHAVE_MOTIVO = 'gos-motivo-saida'

/**
 * Preferências inofensivas que podem ficar no navegador depois de sair
 * (ajustes de tela, sem valores do banco). Todo o resto do app é apagado.
 */
export const PREFERENCIAS = new Set([
  'gos-simulador-v1', // posição dos controles do simulador
  'gos-equipe-necessidade-v1', // quantas pessoas por turno
  'gos-equipe-padrao-v1', // escala padrão da semana
  'gos-operacao-responsavel', // nome de quem imprime etiquetas na cozinha
  'gos-operacao-tamanho', // tamanho da etiqueta escolhido
  CHAVE_TENTATIVAS, // freio de tentativas: precisa sobreviver ao sair
])

/** Chaves que devem ser apagadas ao sair (função pura, testada). */
export function chavesParaApagar(chaves: string[], local: boolean): string[] {
  return chaves.filter((k) => {
    if (k.startsWith('sb-')) return true // sessão do Supabase
    if (!k.startsWith('gos-')) return false // não é do GRILLATO OS
    if (k === CHAVE_MOTIVO) return false
    if (k === 'gos-demo') return !local // modo demonstração fica na aba
    return local ? !PREFERENCIAS.has(k) : true
  })
}

function limparArmazenamento(s: Storage, local: boolean) {
  try {
    const chaves = Array.from({ length: s.length }, (_, i) => s.key(i)).filter((k): k is string => !!k)
    for (const k of chavesParaApagar(chaves, local)) s.removeItem(k)
  } catch { /* sem armazenamento */ }
}

/** Apaga dados do app guardados neste navegador (mantém só preferências de tela). */
export function limparDadosLocais() {
  limparArmazenamento(localStorage, true)
  limparArmazenamento(sessionStorage, false)
}

/** Volta para a tela inicial recarregando a página (limpa também a memória). */
function recomecar() {
  location.replace(location.pathname)
}

/**
 * Sai do sistema. `todos` = sai também dos outros celulares e computadores.
 * Mesmo sem internet, a sessão deste navegador é apagada.
 */
export async function sair(opcoes: { todos?: boolean; motivo?: 'inatividade' } = {}) {
  try {
    if (opcoes.motivo) sessionStorage.setItem(CHAVE_MOTIVO, opcoes.motivo)
    else sessionStorage.removeItem(CHAVE_MOTIVO)
  } catch { /* ignora */ }
  let erro: string | null = null
  try {
    const r = await supabase.auth.signOut({ scope: opcoes.todos ? 'global' : 'local' })
    if (r.error && opcoes.todos) erro = r.error.message
  } catch (e) { erro = (e as Error).message }
  if (erro && opcoes.todos) return erro // não deu para sair dos outros aparelhos: avisa e não sai
  limparDadosLocais()
  recomecar()
  return null
}

/** Lê (e apaga) o motivo da última saída, para mostrar no login. */
export function motivoSaida(): string | null {
  try {
    const m = sessionStorage.getItem(CHAVE_MOTIVO)
    sessionStorage.removeItem(CHAVE_MOTIVO)
    return m
  } catch { return null }
}

// ───────────── Inatividade ─────────────

export const LIMITE_MS = MINUTOS_INATIVIDADE * 60_000
export const AVISO_MS = SEGUNDOS_AVISO * 1000

export type EstadoInatividade = { fase: 'ok' } | { fase: 'aviso'; restanteMs: number } | { fase: 'expirou' }

/** Em que pé está a inatividade (função pura, testada). */
export function estadoInatividade(ultima: number, agora: number, limiteMs = LIMITE_MS, avisoMs = AVISO_MS): EstadoInatividade {
  const parado = agora - ultima
  if (parado >= limiteMs) return { fase: 'expirou' }
  if (parado >= limiteMs - avisoMs) return { fase: 'aviso', restanteMs: limiteMs - parado }
  return { fase: 'ok' }
}

function lerUltima(): number | null {
  try { const v = Number(localStorage.getItem(CHAVE_ATIVIDADE)); return v > 0 ? v : null } catch { return null }
}
/** true quando a última atividade registrada já passou do limite (ex.: voltou no dia seguinte). */
export function inativoDemais(agora = Date.now()): boolean {
  const u = lerUltima()
  return u !== null && estadoInatividade(u, agora).fase === 'expirou'
}

/** Marca "mexeu agora" (compartilhado entre as abas abertas). */
export function marcarAtividade(agora = Date.now()) {
  try { localStorage.setItem(CHAVE_ATIVIDADE, String(agora)) } catch { /* ignora */ }
}

const EVENTOS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'mousemove', 'scroll'] as const

/**
 * Sai sozinho depois de MINUTOS_INATIVIDADE sem uso, com aviso antes.
 * Devolve os segundos que faltam quando o aviso está na tela (ou null).
 */
export function useInatividade(ativo: boolean): { segundos: number | null; continuar: () => void } {
  const [segundos, setSegundos] = useState<number | null>(null)
  const avisando = useRef(false)
  useEffect(() => {
    if (!ativo) return
    if (lerUltima() === null) marcarAtividade()
    let gravadaEm = 0
    const mexeu = () => {
      if (avisando.current) return // com o aviso na tela, só o botão "Continuar" vale
      const agora = Date.now()
      if (agora - gravadaEm > 5000) { gravadaEm = agora; marcarAtividade(agora) }
    }
    const conferir = () => {
      const e = estadoInatividade(lerUltima() ?? Date.now(), Date.now())
      if (e.fase === 'expirou') { void sair({ motivo: 'inatividade' }); return }
      avisando.current = e.fase === 'aviso'
      setSegundos(e.fase === 'aviso' ? Math.ceil(e.restanteMs / 1000) : null)
    }
    conferir()
    EVENTOS.forEach((ev) => window.addEventListener(ev, mexeu, { passive: true }))
    document.addEventListener('visibilitychange', conferir)
    const t = setInterval(conferir, 1000)
    return () => {
      clearInterval(t)
      EVENTOS.forEach((ev) => window.removeEventListener(ev, mexeu))
      document.removeEventListener('visibilitychange', conferir)
    }
  }, [ativo])
  return { segundos, continuar: () => { avisando.current = false; marcarAtividade(); setSegundos(null) } }
}

// ───────────── Duas etapas (MFA) ─────────────

/** Lê o nível de segurança ("aal") de dentro do token, sem ir ao servidor. */
export function nivelDoToken(token: string): string | null {
  try {
    const parte = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return (JSON.parse(atob(parte.padEnd(parte.length + ((4 - (parte.length % 4)) % 4), '='))) as { aal?: string }).aal ?? null
  } catch { return null }
}

/** true quando a pessoa tem verificação em duas etapas ativa e ainda não digitou o código nesta sessão. */
export function faltaCodigo(session: Session | null): boolean {
  if (!session) return false
  const temFator = (session.user.factors ?? []).some((f) => f.status === 'verified')
  return temFator && nivelDoToken(session.access_token) !== 'aal2'
}
