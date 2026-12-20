import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

export default function NovaSenha() {
  const { fimRecuperacao } = useAuth()
  const [senha, setSenha] = useState('')
  const [confirma, setConfirma] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (senha.length < 8) return setError('Use pelo menos 8 caracteres.')
    if (senha !== confirma) return setError('As duas senhas não são iguais.')
    setBusy(true)
    setError(undefined)
    const { error } = await supabase.auth.updateUser({ password: senha })
    setBusy(false)
    if (error) {
      if (error.code === 'same_password') return setError('A nova senha precisa ser diferente da anterior.')
      if (error.code === 'weak_password') return setError('Senha muito fraca. Use uma frase longa ou misture letras, números e símbolos.')
      if (error.code === 'insufficient_aal') return setError('Digite antes o código de duas etapas. Recarregue a página.')
      return setError('Não foi possível salvar a nova senha. Peça um novo link e tente de novo.')
    }
    fimRecuperacao()
    location.hash = '#/'
  }
  return (
    <div className="login">
      <form onSubmit={submit}>
        <h1><i>G</i>Nova senha</h1>
        <p style={{ margin: 0, color: 'var(--mute)' }}>Crie a nova senha do GRILLATO OS. Ela vale também para os outros painéis da Grillato que usam esta conta.</p>
        <label className="field">Nova senha<input id="nova-senha" type="password" autoComplete="new-password" required value={senha} onChange={(e) => setSenha(e.target.value)} /></label>
        <label className="field">Repita a senha<input id="confirma-senha" type="password" autoComplete="new-password" required value={confirma} onChange={(e) => setConfirma(e.target.value)} /></label>
        {error && <div className="notice red">{error}</div>}
        <button className="btn" disabled={busy}>{busy ? 'Salvando…' : 'Salvar e entrar'}</button>
      </form>
    </div>
  )
}
