// Ligação com o navegador: service worker (public/sw.js), permissão e inscrição de push.
// O service worker só mostra notificações; não guarda nada em cache.
import { nomeDoAparelho, type InfoAparelho } from './aparelho'

const BASE = import.meta.env.BASE_URL // "/ofc-grillato/"

export function infoAparelho(): InfoAparelho {
  const nav = navigator as Navigator & { standalone?: boolean }
  const instalado = (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) || nav.standalone === true
  const temPush = 'serviceWorker' in navigator && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window
  return {
    ua: navigator.userAgent,
    toques: navigator.maxTouchPoints ?? 0,
    instalado,
    temPush,
    permissao: 'Notification' in window ? Notification.permission : null,
  }
}

export const nomeSugerido = () => nomeDoAparelho(navigator.userAgent, navigator.maxTouchPoints ?? 0)

function b64urlParaBytes(t: string): Uint8Array<ArrayBuffer> {
  const s = t.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(s.padEnd(s.length + ((4 - (s.length % 4)) % 4), '='))
  const out = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function mesmaChave(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return false
  const x = new Uint8Array(a)
  return x.length === b.length && x.every((v, i) => v === b[i])
}

/** Inscrição de push deste navegador (ou null). */
export async function inscricaoAtual(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator)) return null
  const reg = await navigator.serviceWorker.getRegistration(BASE)
  return reg ? await reg.pushManager.getSubscription() : null
}

/**
 * Pede permissão (tem de ser a PRIMEIRA coisa depois do toque, senão o iPhone recusa),
 * registra o service worker e inscreve este aparelho com a chave pública do servidor.
 */
export async function pedirPermissao(): Promise<NotificationPermission> {
  return await Notification.requestPermission()
}

export async function inscrever(chavePublica: string): Promise<{ endpoint: string; p256dh: string; auth: string }> {
  const chave = b64urlParaBytes(chavePublica)
  await navigator.serviceWorker.register(`${BASE}sw.js`, { scope: BASE })
  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (sub && !mesmaChave(sub.options.applicationServerKey, chave)) { await sub.unsubscribe(); sub = null } // chave do servidor mudou
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave })
  const j = sub.toJSON()
  if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) throw new Error('O navegador não devolveu os dados da inscrição.')
  return { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }
}

/** Cancela a inscrição deste navegador (o registro no banco é apagado à parte). */
export async function cancelarAqui(): Promise<string | null> {
  const sub = await inscricaoAtual()
  if (!sub) return null
  const endpoint = sub.endpoint
  await sub.unsubscribe()
  return endpoint
}
