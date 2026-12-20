import { useEffect, useState, type FormEvent } from 'react'
import type { AuthError } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { freio, resumo, textoEspera, POLITICA_LOGIN, POLITICA_NAVEGADOR, POLITICA_RESET } from '../lib/tentativas'
import { marcarAtividade, motivoSaida } from '../lib/sessao'
import { Captcha, captchaLigado } from '../lib/Captcha'

const ERRO_LOGIN = 'E-mail ou senha incorretos.'
// Lido uma vez ao abrir a página (depois de sair, a página é recarregada).
const SAIU_POR_INATIVIDADE = motivoSaida() === 'inatividade'
const AVISO_RESET = 'Se este e-mail tiver acesso ao GRILLATO OS, chega em alguns minutos um link para criar uma nova senha. Olhe também o spam.'

/** Mensagem que não revela se o e-mail existe. */
function mensagemErro(e: AuthError): string {
  if (e.code === 'captcha_failed') return 'Confirme a caixa "não sou um robô" e tente de novo.'
  if (e.status === 429 || e.code === 'over_request_rate_limit') return 'Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.'
  if (e.name === 'AuthRetryableFetchError' || e.status === 0) return 'Sem conexão com o servidor. Confira a internet e tente de novo.'
  return ERRO_LOGIN
}

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string>()
  const [aviso, setAviso] = useState<string | undefined>(() => (SAIU_POR_INATIVIDADE ? 'Você saiu automaticamente depois de um tempo sem usar o sistema. Entre de novo.' : undefined))
  const [busy, setBusy] = useState(false)
  const [esqueci, setEsqueci] = useState(false)
  const [captcha, setCaptcha] = useState<string | null>(null)
  const [captchaVez, setCaptchaVez] = useState(0)
  const [esperaAte, setEsperaAte] = useState(0)
  const [agora, setAgora] = useState(Date.now())

  // Contagem regressiva quando há bloqueio por tentativas.
  useEffect(() => {
    if (esperaAte <= agora) return
    const t = setTimeout(() => setAgora(Date.now()), 1000)
    return () => clearTimeout(t)
  }, [esperaAte, agora])
  const restante = Math.max(0, esperaAte - agora)

  function bloquear(ms: number) {
    const n = Date.now()
    setAgora(n)
    setEsperaAte(n + ms)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError(undefined)
    setAviso(undefined)
    if (captchaLigado && !captcha) return setError('Confirme a caixa "não sou um robô".')
    const h = await resumo(email)
    const chave = (esqueci ? 'reset:' : 'login:') + h
    const politica = esqueci ? POLITICA_RESET : POLITICA_LOGIN
    const espera = Math.max(freio.espera(chave, politica), esqueci ? 0 : freio.espera('navegador', POLITICA_NAVEGADOR))
    if (espera > 0) {
      bloquear(espera)
      return setError(`Muitas tentativas. Por segurança, espere ${textoEspera(espera)} para tentar de novo.`)
    }
    setBusy(true)
    const captchaToken = captcha ?? undefined
    try {
      if (esqueci) {
        freio.falhou(chave) // cada pedido de link conta, mesmo dando certo
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname, captchaToken })
        if (error && error.code === 'captcha_failed') setError(mensagemErro(error))
        else setAviso(AVISO_RESET) // mesma resposta exista ou não o e-mail
      } else {
        marcarAtividade() // antes: a sessão nova não pode nascer "inativa demais"
        const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } })
        if (error) {
          const semRede = error.name === 'AuthRetryableFetchError' || error.status === 0
          if (!semRede) { freio.falhou(chave); freio.falhou('navegador') }
          setError(mensagemErro(error))
          setPassword('')
        } else {
          freio.limpar(chave)
          freio.limpar('navegador')
        }
      }
    } finally {
      setBusy(false)
      if (captchaLigado) { setCaptcha(null); setCaptchaVez((v) => v + 1) } // cada token vale uma vez
    }
  }

  return (
    <div className="login">
      <form onSubmit={submit}>
        <h1><i>G</i>GRILLATO OS</h1>
        <p style={{ margin: 0, color: 'var(--mute)' }}>
          {esqueci ? 'Informe seu e-mail. Vamos mandar um link para você criar uma nova senha.' : 'Entre com a mesma conta que você usa nos outros painéis da Grillato.'}
        </p>
        <label className="field">E-mail<input id="email" type="email" autoComplete="username" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {!esqueci && (
          <label className="field">Senha<input id="password" type="password" autoComplete="current-password" required maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        )}
        <Captcha key={captchaVez} onToken={setCaptcha} />
        {error && <div className="notice red" role="alert">{error}</div>}
        {aviso && <div className="notice ok" role="status">{aviso}</div>}
        <button className="btn" disabled={busy || restante > 0}>
          {busy ? 'Aguarde…' : restante > 0 ? `Aguarde ${textoEspera(restante)}` : esqueci ? 'Enviar link' : 'Entrar'}
        </button>
        <button type="button" className="btn ghost" onClick={() => { setEsqueci(!esqueci); setError(undefined); setAviso(undefined); setEsperaAte(0) }}>
          {esqueci ? 'Voltar para o login' : 'Esqueci minha senha'}
        </button>
        <a href="?demo" style={{ fontSize: 14, textAlign: 'center' }}>Ver com dados de exemplo</a>
      </form>
    </div>
  )
}
