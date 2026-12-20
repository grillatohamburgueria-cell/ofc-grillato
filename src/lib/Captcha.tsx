// Caixa "não sou um robô" (Cloudflare Turnstile ou hCaptcha). Só aparece quando
// CAPTCHA.siteKey está preenchida em seguranca.config.ts.
import { useEffect, useRef } from 'react'
import { CAPTCHA } from './seguranca.config'

export const captchaLigado = CAPTCHA.siteKey.trim() !== ''

type Widget = { render: (el: HTMLElement, opts: Record<string, unknown>) => string | number; remove?: (id: string) => void }
declare global { interface Window { turnstile?: Widget; hcaptcha?: Widget } }

const SCRIPT = {
  turnstile: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
  hcaptcha: 'https://js.hcaptcha.com/1/api.js?render=explicit&recaptchacompat=off&hl=pt-BR',
}

let carregando: Promise<void> | null = null
function carregarScript(): Promise<void> {
  carregando ??= new Promise((ok, falha) => {
    const s = document.createElement('script')
    s.src = SCRIPT[CAPTCHA.provedor]
    s.async = true
    s.onload = () => ok()
    s.onerror = () => { carregando = null; falha(new Error('captcha')) }
    document.head.appendChild(s)
  })
  return carregando
}

/** Mostra a caixa e avisa o token (ou null quando expira). Troque a `key` para pedir um novo. */
export function Captcha({ onToken }: { onToken: (t: string | null) => void }) {
  const caixa = useRef<HTMLDivElement>(null)
  const cb = useRef(onToken)
  cb.current = onToken
  useEffect(() => {
    if (!captchaLigado) return
    let vivo = true
    let id: string | number | undefined
    carregarScript().then(() => {
      const w = CAPTCHA.provedor === 'turnstile' ? window.turnstile : window.hcaptcha
      if (!vivo || !w || !caixa.current) return
      id = w.render(caixa.current, {
        sitekey: CAPTCHA.siteKey,
        callback: (t: string) => cb.current(t),
        'expired-callback': () => cb.current(null),
        'error-callback': () => cb.current(null),
        ...(CAPTCHA.provedor === 'turnstile' ? { language: 'pt-br' } : {}),
      })
    }).catch(() => cb.current(null))
    return () => {
      vivo = false
      const w = CAPTCHA.provedor === 'turnstile' ? window.turnstile : window.hcaptcha
      if (id !== undefined) try { w?.remove?.(String(id)) } catch { /* ignora */ }
    }
  }, [])
  if (!captchaLigado) return null
  return <div ref={caixa} style={{ minHeight: 65 }} />
}
