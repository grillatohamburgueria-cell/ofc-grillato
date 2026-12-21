import { useEffect, useState, type FormEvent } from 'react'
import type { AppModule } from './types'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { sair } from '../lib/sessao'
import { MINUTOS_INATIVIDADE } from '../lib/seguranca.config'
import { freio, resumo, textoEspera, POLITICA_CODIGO } from '../lib/tentativas'
import { Card, Notice, PageHead } from '../ui/components'
import { CampoCodigo } from './VerificarCodigo'

type Fator = { id: string; criadoEm: string }
type Cadastro = { id: string; qr: string; segredo: string }

const ERRO_CODIGO = 'Código incorreto ou vencido. Digite o código que está aparecendo agora no app.'

function DuasEtapas() {
  const { session, demo } = useAuth()
  const [fator, setFator] = useState<Fator | null>()
  const [cadastro, setCadastro] = useState<Cadastro>()
  const [desligando, setDesligando] = useState(false)
  const [codigo, setCodigo] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tom: 'ok' | 'red'; texto: string }>()

  async function carregar() {
    if (demo) return setFator(null)
    const { data, error } = await supabase.auth.mfa.listFactors()
    if (error) return setMsg({ tom: 'red', texto: 'Não foi possível consultar a verificação em duas etapas.' })
    const f = data.totp[0]
    setFator(f ? { id: f.id, criadoEm: f.created_at } : null)
  }
  useEffect(() => { void carregar() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  /** Confere o código com freio contra tentativas repetidas. */
  async function conferir(factorId: string): Promise<boolean> {
    const chave = 'codigo:' + (await resumo(session?.user.id ?? ''))
    const espera = freio.espera(chave, POLITICA_CODIGO)
    if (espera > 0) { setMsg({ tom: 'red', texto: `Muitas tentativas. Espere ${textoEspera(espera)}.` }); return false }
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: codigo })
    if (error) { freio.falhou(chave); setCodigo(''); setMsg({ tom: 'red', texto: ERRO_CODIGO }); return false }
    freio.limpar(chave)
    return true
  }

  async function comecar() {
    setBusy(true)
    setMsg(undefined)
    // Apaga tentativas de cadastro que ficaram pela metade.
    const lista = await supabase.auth.mfa.listFactors()
    for (const f of lista.data?.all ?? []) if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id })
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'GRILLATO OS', issuer: 'GRILLATO OS' })
    setBusy(false)
    if (error || !data) return setMsg({ tom: 'red', texto: 'Não foi possível começar. Confira se a verificação em duas etapas (TOTP) está ligada no Supabase e tente de novo.' })
    setCadastro({ id: data.id, qr: data.totp.qr_code, segredo: data.totp.secret })
  }

  async function cancelarCadastro() {
    if (cadastro) await supabase.auth.mfa.unenroll({ factorId: cadastro.id })
    setCadastro(undefined)
    setCodigo('')
  }

  async function confirmarCadastro(e: FormEvent) {
    e.preventDefault()
    if (!cadastro) return
    setBusy(true)
    setMsg(undefined)
    const ok = await conferir(cadastro.id)
    setBusy(false)
    if (!ok) return
    setCadastro(undefined)
    setCodigo('')
    setMsg({ tom: 'ok', texto: 'Pronto! A partir de agora, depois da senha, o sistema vai pedir o código do app. Por segurança, os outros aparelhos conectados foram desconectados.' })
    await carregar()
  }

  async function desligar(e: FormEvent) {
    e.preventDefault()
    if (!fator) return
    setBusy(true)
    setMsg(undefined)
    // Pede um código novo antes de desligar: quem pegou o computador aberto não consegue.
    if (!(await conferir(fator.id))) return setBusy(false)
    const { error } = await supabase.auth.mfa.unenroll({ factorId: fator.id })
    if (!error) await supabase.auth.refreshSession()
    setBusy(false)
    setCodigo('')
    if (error) return setMsg({ tom: 'red', texto: 'Não foi possível desligar. Tente de novo.' })
    setDesligando(false)
    setMsg({ tom: 'ok', texto: 'Verificação em duas etapas desligada. Agora o login pede só e-mail e senha.' })
    await carregar()
  }

  return (
    <Card title="Verificação em duas etapas" sub="Além da senha, o login pede um código que muda a cada 30 segundos no seu celular. Se alguém descobrir sua senha, ainda assim não entra.">
      {demo && <Notice tone="info">No modo demonstração não dá para ativar. Entre com sua conta para usar.</Notice>}
      {msg && <Notice tone={msg.tom}>{msg.texto}</Notice>}
      {fator === undefined && !demo && <p>Carregando…</p>}

      {fator === null && !cadastro && (
        <div style={{ display: 'grid', gap: 10 }}>
          <p style={{ margin: 0 }}><b>Situação:</b> desligada.</p>
          <p style={{ margin: 0, color: 'var(--mute)' }}>Você vai precisar de um app autenticador no celular, por exemplo Google Authenticator ou Microsoft Authenticator (gratuitos).</p>
          <div><button className="btn" onClick={comecar} disabled={busy || demo}>{busy ? 'Aguarde…' : 'Ativar verificação em duas etapas'}</button></div>
        </div>
      )}

      {cadastro && (
        <form onSubmit={confirmarCadastro} style={{ display: 'grid', gap: 12, maxWidth: 420 }}>
          <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6 }}>
            <li>Abra o app autenticador e toque em <b>adicionar</b> (+).</li>
            <li>Escolha <b>ler código QR</b> e aponte para a imagem abaixo.</li>
            <li>Digite o código de 6 números que aparecer no app.</li>
          </ol>
          <img src={cadastro.qr} alt="Código QR para o app autenticador" width={200} height={200} style={{ background: '#fff', padding: 8, borderRadius: 8 }} />
          <details>
            <summary>Não consigo ler o QR</summary>
            <p style={{ margin: '6px 0 0' }}>No app, escolha "digitar chave" e use esta chave (não mostre para ninguém):</p>
            <code style={{ wordBreak: 'break-all', userSelect: 'all' }}>{cadastro.segredo}</code>
          </details>
          <CampoCodigo valor={codigo} onChange={setCodigo} id="codigo-ativar" />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn" disabled={busy || codigo.length !== 6}>{busy ? 'Conferindo…' : 'Confirmar e ativar'}</button>
            <button type="button" className="btn ghost" onClick={cancelarCadastro} disabled={busy}>Cancelar</button>
          </div>
        </form>
      )}

      {fator && (
        <div style={{ display: 'grid', gap: 10 }}>
          <p style={{ margin: 0 }}><b>Situação:</b> ativa desde {new Date(fator.criadoEm).toLocaleDateString('pt-BR')}.</p>
          {!desligando ? (
            <div><button className="btn ghost" onClick={() => { setDesligando(true); setMsg(undefined) }}>Desligar</button></div>
          ) : (
            <form onSubmit={desligar} style={{ display: 'grid', gap: 10, maxWidth: 420 }}>
              <p style={{ margin: 0 }}>Para desligar, digite o código que está aparecendo agora no app.</p>
              <CampoCodigo valor={codigo} onChange={setCodigo} id="codigo-desligar" />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="btn" disabled={busy || codigo.length !== 6}>{busy ? 'Conferindo…' : 'Desligar verificação'}</button>
                <button type="button" className="btn ghost" onClick={() => { setDesligando(false); setCodigo('') }} disabled={busy}>Voltar</button>
              </div>
            </form>
          )}
        </div>
      )}
    </Card>
  )
}

function Sessoes() {
  const { demo } = useAuth()
  const [busy, setBusy] = useState(false)
  const [erro, setErro] = useState<string>()
  async function sairDeTodos() {
    if (!confirm('Sair do GRILLATO OS em todos os celulares e computadores, inclusive este?')) return
    setBusy(true)
    const e = await sair({ todos: true })
    setBusy(false)
    if (e) setErro('Não foi possível sair dos outros aparelhos agora (sem conexão?). Tente de novo.')
  }
  return (
    <Card title="Aparelhos conectados" sub="Use se perdeu o celular, esqueceu o sistema aberto em outro computador ou acha que alguém sabe sua senha (troque a senha também).">
      {erro && <Notice tone="red">{erro}</Notice>}
      <div><button className="btn" onClick={sairDeTodos} disabled={busy || demo}>{busy ? 'Saindo…' : 'Sair de todos os dispositivos'}</button></div>
      <p style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--mute)' }}>
        Outros aparelhos são desconectados em até 1 hora. Por segurança, o sistema também sai sozinho depois de {MINUTOS_INATIVIDADE} minutos sem uso.
      </p>
    </Card>
  )
}

export function Seguranca() {
  return (
    <>
      <PageHead title="Segurança da conta" sub="Proteja o acesso aos números da Grillato." />
      <div style={{ display: 'grid', gap: 16 }}>
        <DuasEtapas />
        <Sessoes />
      </div>
    </>
  )
}

const conta: AppModule = {
  id: 'conta',
  section: 'Sistema',
  order: 99,
  routes: [{ path: 'conta/seguranca', label: 'Segurança da conta', element: <Seguranca /> }],
}
export default conta
