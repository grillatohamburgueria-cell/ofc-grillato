import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string>()
  const [aviso, setAviso] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [esqueci, setEsqueci] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(undefined)
    setAviso(undefined)
    if (esqueci) {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname })
      if (error) setError(error.message)
      else setAviso(`Se ${email} tiver acesso ao GRILLATO OS, chega em alguns minutos um e-mail com o link para criar uma nova senha. Olhe também o spam.`)
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) setError(error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : error.message)
    }
    setBusy(false)
  }

  return (
    <div className="login">
      <form onSubmit={submit}>
        <h1><i>G</i>GRILLATO OS</h1>
        <p style={{ margin: 0, color: 'var(--mute)' }}>
          {esqueci ? 'Informe seu e-mail. Vamos mandar um link para você criar uma nova senha.' : 'Entre com a mesma conta que você usa nos outros painéis da Grillato.'}
        </p>
        <label className="field">E-mail<input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        {!esqueci && (
          <label className="field">Senha<input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        )}
        {error && <div className="notice red">{error}</div>}
        {aviso && <div className="notice ok">{aviso}</div>}
        <button className="btn" disabled={busy}>{busy ? 'Aguarde…' : esqueci ? 'Enviar link' : 'Entrar'}</button>
        <button type="button" className="btn ghost" onClick={() => { setEsqueci(!esqueci); setError(undefined); setAviso(undefined) }}>
          {esqueci ? 'Voltar para o login' : 'Esqueci minha senha'}
        </button>
        <a href="?demo" style={{ fontSize: 14, textAlign: 'center' }}>Ver com dados de exemplo</a>
      </form>
    </div>
  )
}
