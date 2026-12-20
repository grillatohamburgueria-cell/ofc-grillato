// Freio contra tentativas repetidas (força bruta) no login, no "esqueci minha senha"
// e no código de duas etapas. Depois de algumas falhas, o botão fica bloqueado por
// um tempo que dobra a cada nova falha.
//
// IMPORTANTE: isto só atrapalha quem usa a tela do site. Um robô que fala direto
// com o servidor passa por fora. A proteção de verdade fica no Supabase (limites
// de tentativas e CAPTCHA, ver seguranca.config.ts). Aqui é uma camada a mais.
//
// O e-mail NUNCA é guardado: a chave é um resumo (hash SHA-256) dele.

export type Politica = { livres: number; baseMs: number; maxMs: number }
export type Registro = { falhas: number; ultima: number }

const MIN = 60_000
/** Por e-mail: 3 erros livres, depois 15 s, 30 s, 1 min… até 15 min. */
export const POLITICA_LOGIN: Politica = { livres: 3, baseMs: 15_000, maxMs: 15 * MIN }
/** Neste navegador, somando todos os e-mails (robô testando vários e-mails). */
export const POLITICA_NAVEGADOR: Politica = { livres: 10, baseMs: 30_000, maxMs: 30 * MIN }
/** Pedidos de link de nova senha: cada pedido conta. */
export const POLITICA_RESET: Politica = { livres: 2, baseMs: MIN, maxMs: 30 * MIN }
/** Código de duas etapas. */
export const POLITICA_CODIGO: Politica = { livres: 5, baseMs: 30_000, maxMs: 15 * MIN }

/** Falhas antigas são esquecidas depois de 24 h sem novas tentativas. */
export const VALIDADE_MS = 24 * 60 * MIN

/** Quanto tempo esperar depois da última falha, dado o total de falhas. */
export function atraso(falhas: number, p: Politica): number {
  if (falhas <= p.livres) return 0
  const exp = Math.min(falhas - p.livres - 1, 30)
  return Math.min(p.maxMs, p.baseMs * 2 ** exp)
}

/** Milissegundos que ainda faltam para poder tentar de novo (0 = pode tentar). */
export function esperaRestante(r: Registro | undefined, agora: number, p: Politica): number {
  if (!r || agora - r.ultima > VALIDADE_MS) return 0
  return Math.max(0, r.ultima + atraso(r.falhas, p) - agora)
}

/** Novo registro depois de uma falha. */
export function comFalha(r: Registro | undefined, agora: number): Registro {
  const base = !r || agora - r.ultima > VALIDADE_MS ? 0 : r.falhas
  return { falhas: base + 1, ultima: agora }
}

/** "45 s", "2 min", "15 min". */
export function textoEspera(ms: number): string {
  const s = Math.ceil(ms / 1000)
  if (s < 60) return `${s} s`
  return `${Math.ceil(s / 60)} min`
}

// ───────────── Armazenamento (localStorage) ─────────────

export const CHAVE_TENTATIVAS = 'gos-tentativas'
type Mapa = Record<string, Registro>

function ler(): Mapa {
  try {
    const m = JSON.parse(localStorage.getItem(CHAVE_TENTATIVAS) ?? '{}') as Mapa
    return m && typeof m === 'object' ? m : {}
  } catch { return {} }
}
function gravar(m: Mapa) {
  const agora = Date.now()
  for (const k of Object.keys(m)) if (agora - m[k].ultima > VALIDADE_MS) delete m[k]
  try { localStorage.setItem(CHAVE_TENTATIVAS, JSON.stringify(m)) } catch { /* sem armazenamento */ }
}

/** Resumo (hash) de um texto, para não guardar o e-mail. */
export async function resumo(texto: string): Promise<string> {
  const dado = 'grillato-os:' + texto.trim().toLowerCase()
  const subtle = globalThis.crypto?.subtle
  if (subtle) {
    const h = await subtle.digest('SHA-256', new TextEncoder().encode(dado))
    return [...new Uint8Array(h)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('')
  }
  // Sem crypto.subtle (página fora de https): FNV-1a simples, ainda sem o e-mail em texto.
  let h = 0x811c9dc5
  for (let i = 0; i < dado.length; i++) h = Math.imul(h ^ dado.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(16)
}

export const freio = {
  espera(chave: string, p: Politica, agora = Date.now()) { return esperaRestante(ler()[chave], agora, p) },
  falhou(chave: string, agora = Date.now()) { const m = ler(); m[chave] = comFalha(m[chave], agora); gravar(m) },
  limpar(chave: string) { const m = ler(); delete m[chave]; gravar(m) },
}
