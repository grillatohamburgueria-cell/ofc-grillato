import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { sair } from '../lib/sessao'
import { freio, resumo, textoEspera, POLITICA_CODIGO } from '../lib/tentativas'

/** Campo de código de 6 dígitos (app autenticador). */
export function CampoCodigo({ valor, onChange, id = 'codigo' }: { valor: string; onChange: (v: string) => void; id?: string }) {
  return (
    <label className="field">
      Código de 6 números do app autenticador
      <input
        id={id} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required
        value={valor} onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        style={{ letterSpacing: '0.3em', fontSize: 20 }}
      />
    </label>
  )
}

/** Depois da senha: pede o código de duas etapas (quem ativou a verificação). */
export default function VerificarCodigo() {
  const { session } = useAuth()
  const [codigo, setCodigo] = useState('')
  const [fatorId, setFatorId] = useState<string>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    supabase.auth.mfa.listFactors().then(({ data, error }) => {
      if (error) return setError('Não foi possível carregar a verificação em duas etapas. Recarregue a página.')
      setFatorId(data.totp[0]?.id)
    })
  }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!fatorId || busy) return
    const chave = 'codigo:' + (await resumo(session?.user.id ?? ''))
    const espera = freio.espera(chave, POLITICA_CODIGO)
    if (espera > 0) return setError(`Muitas tentativas. Por segurança, espere ${textoEspera(espera)}.`)
    setBusy(true)
    setError(undefined)
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: fatorId, code: codigo })
    setBusy(false)
    if (error) {
      freio.falhou(chave)
      setCodigo('')
      return setError(error.status === 429 ? 'Muitas tentativas. Aguarde alguns minutos.' : 'Código incorreto ou vencido. Confira o app e digite o código que está aparecendo agora.')
    }
    freio.limpar(chave)
  }

  return (
    <div className="login">
      <form onSubmit={submit}>
        <h1><i>G</i>Verificação em duas etapas</h1>
        <p style={{ margin: 0, color: 'var(--mute)' }}>Abra o app autenticador no celular (Google Authenticator, Microsoft Authenticator…) e digite o código do GRILLATO OS.</p>
        <CampoCodigo valor={codigo} onChange={setCodigo} />
        {error && <div className="notice red" role="alert">{error}</div>}
        <button className="btn" disabled={busy || !fatorId || codigo.length !== 6}>{busy ? 'Conferindo…' : 'Confirmar'}</button>
        <button type="button" className="btn ghost" onClick={() => void sair()}>Cancelar e sair</button>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--mute)' }}>Perdeu o celular? Peça para o administrador do Supabase remover a verificação em duas etapas da sua conta.</p>
      </form>
    </div>
  )
}
