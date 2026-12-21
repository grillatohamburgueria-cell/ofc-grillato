// Botão flutuante "Suporte" + painel de chat com a IA (edge function suporte-chat).
// O navegador fala só com o Supabase (a função); nunca diretamente com a IA (Google Gemini ou Anthropic).
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useAuth } from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import { SUPABASE_URL_PADRAO } from '../../lib/seguranca.config'
import { conversaDemo, formatarResposta, lerEventosSSE, mensagemDeErro, RESPOSTA_DEMO, SUGESTOES, type Msg } from './logica'
import './suporte.css'

const URL_FUNCAO = `${import.meta.env.VITE_SUPABASE_URL ?? SUPABASE_URL_PADRAO}/functions/v1/suporte-chat`
// As tabelas do chat ainda não estão no database.types.ts gerado.
const db = supabase as unknown as SupabaseClient

let seq = 0
const novoId = () => `m${Date.now()}-${++seq}`

function Texto({ texto }: { texto: string }) {
  return (
    <>
      {formatarResposta(texto).map((b, i) => {
        const conteudo = b.trechos.map((t, j) => (t.negrito ? <strong key={j}>{t.texto}</strong> : <span key={j}>{t.texto}</span>))
        return b.tipo === 'p' ? <p key={i}>{conteudo}</p> : <p key={i} className={`sup-item ${b.tipo}`}>{conteudo}</p>
      })}
    </>
  )
}

export default function Suporte() {
  const { session, demo } = useAuth()
  const [aberto, setAberto] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [conversaId, setConversaId] = useState<string | null>(null)
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [carregou, setCarregou] = useState(false)
  const fim = useRef<HTMLDivElement>(null)
  const campo = useRef<HTMLTextAreaElement>(null)
  const cancelar = useRef<AbortController | null>(null)

  // Histórico: última conversa do próprio usuário (RLS). Sem a tabela ainda, começa vazio.
  useEffect(() => {
    if (!aberto || carregou) return
    setCarregou(true)
    if (demo) { setMsgs(conversaDemo()); return }
    if (!session) return
    void (async () => {
      const { data: conv } = await db.from('suporte_conversas').select('id').order('updated_at', { ascending: false }).limit(1).maybeSingle()
      if (!conv?.id) return
      const { data } = await db.from('suporte_mensagens').select('id, papel, conteudo, ferramentas').eq('conversa_id', conv.id).order('created_at').limit(60)
      if (!data) return
      setConversaId(conv.id as string)
      setMsgs((atual) => (atual.length ? atual : data.map((m) => ({ id: m.id as string, papel: m.papel as Msg['papel'], texto: m.conteudo as string, ferramentas: (m.ferramentas as string[]) ?? [] }))))
    })()
  }, [aberto, carregou, demo, session])

  useEffect(() => { fim.current?.scrollIntoView({ block: 'end' }) }, [msgs, status, erro, aberto])
  useEffect(() => { if (aberto) campo.current?.focus() }, [aberto])
  useEffect(() => () => cancelar.current?.abort(), [])

  // Esc fecha; no celular o painel ocupa a tela inteira, então trava a rolagem do fundo.
  useEffect(() => {
    if (!aberto) return
    const tecla = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') setAberto(false) }
    window.addEventListener('keydown', tecla)
    document.body.classList.add('sup-aberto')
    return () => { window.removeEventListener('keydown', tecla); document.body.classList.remove('sup-aberto') }
  }, [aberto])

  if (!session && !demo) return null

  async function enviar(pergunta: string) {
    const q = pergunta.trim()
    if (!q || enviando) return
    setErro(null)
    setTexto('')
    const idResp = novoId()
    setMsgs((m) => [...m, { id: novoId(), papel: 'user', texto: q }])
    if (demo) {
      setMsgs((m) => [...m, { id: idResp, papel: 'assistant', texto: RESPOSTA_DEMO, exemplo: true }])
      return
    }
    setEnviando(true)
    setStatus('Pensando…')
    const ctrl = new AbortController()
    cancelar.current = ctrl
    try {
      const { data } = await supabase.auth.getSession()
      const token = data.session?.access_token
      if (!token) throw new Error(mensagemDeErro(401))
      const res = await fetch(URL_FUNCAO, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ mensagem: q, conversa_id: conversaId }),
        signal: ctrl.signal,
      })
      if (!res.ok || !res.body) {
        const corpo = await res.json().catch(() => null) as { error?: string } | null
        throw new Error(mensagemDeErro(res.status, corpo?.error))
      }
      const leitor = res.body.getReader()
      const dec = new TextDecoder()
      let buffer = ''
      let resposta = ''
      const ferramentas: string[] = []
      const atualizar = () => setMsgs((m) => {
        const outras = m.filter((x) => x.id !== idResp)
        return [...outras, { id: idResp, papel: 'assistant', texto: resposta, ferramentas: [...ferramentas] }]
      })
      for (;;) {
        const { value, done } = await leitor.read()
        if (done) break
        const lido = lerEventosSSE(buffer + dec.decode(value, { stream: true }))
        buffer = lido.resto
        for (const { evento, dados } of lido.eventos) {
          if (evento === 'inicio' && typeof dados.conversa_id === 'string') setConversaId(dados.conversa_id)
          else if (evento === 'ferramenta' && typeof dados.nome === 'string') {
            if (!ferramentas.includes(dados.nome)) ferramentas.push(dados.nome)
            setStatus(`Consultando ${dados.nome}…`)
          } else if (evento === 'texto' && typeof dados.t === 'string') {
            resposta += dados.t
            setStatus(null)
            atualizar()
          } else if (evento === 'erro' && typeof dados.msg === 'string') setErro(dados.msg)
        }
      }
      if (!resposta.trim()) setErro((e) => e ?? 'O suporte não conseguiu responder. Tente de novo.')
    } catch (e) {
      if (ctrl.signal.aborted) return
      setErro(e instanceof TypeError ? 'Sem conexão com o servidor. Confira a internet e tente de novo.' : e instanceof Error ? e.message : String(e))
    } finally {
      setEnviando(false)
      setStatus(null)
      cancelar.current = null
    }
  }

  function novaConversa() {
    cancelar.current?.abort()
    setMsgs(demo ? conversaDemo() : [])
    setConversaId(null)
    setErro(null)
  }

  const submeter = (e: FormEvent) => { e.preventDefault(); void enviar(texto) }
  const teclas = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void enviar(texto) }
  }
  const vazio = msgs.length === 0

  return (
    <>
      {!aberto && (
        <button className="sup-fab" onClick={() => setAberto(true)} aria-label="Abrir chat de suporte">
          <span aria-hidden="true">?</span> Suporte
        </button>
      )}
      {aberto && (
        <section className="sup-painel" role="dialog" aria-modal="false" aria-labelledby="sup-titulo">
          <header className="sup-topo">
            <div>
              <h2 id="sup-titulo">Suporte</h2>
              <small>IA que lê os dados do sistema. Não altera nada.</small>
            </div>
            <div className="sup-acoes">
              {!vazio && <button type="button" onClick={novaConversa}>Nova conversa</button>}
              <button type="button" onClick={() => setAberto(false)} aria-label="Fechar chat">✕</button>
            </div>
          </header>

          <div className="sup-lista" aria-live="polite">
            {demo && <div className="sup-aviso">Exemplo de conversa com DADOS FICTÍCIOS (modo demonstração).</div>}
            {vazio && (
              <div className="sup-boasvindas">
                <p>Pergunte sobre o caixa, boletos, vendas ou CMV. A resposta mostra de onde veio cada número.</p>
              </div>
            )}
            {msgs.map((m) => (
              <div key={m.id} className={`sup-msg ${m.papel}`}>
                <div className="sup-balao">
                  {m.papel === 'assistant' ? <Texto texto={m.texto} /> : <p>{m.texto}</p>}
                </div>
                {m.papel === 'assistant' && !!m.ferramentas?.length && (
                  <div className="sup-fonte">Consultou: {m.ferramentas.join(', ')}</div>
                )}
              </div>
            ))}
            {status && (
              <div className="sup-msg assistant" role="status">
                <div className="sup-balao sup-digitando"><span className="sup-pontos" aria-hidden="true"><i /><i /><i /></span>{status}</div>
              </div>
            )}
            {erro && <div className="sup-erro" role="alert">{erro}</div>}
            <div ref={fim} />
          </div>

          {(vazio || demo) && !enviando && (
            <div className="sup-sugestoes" aria-label="Perguntas sugeridas">
              {SUGESTOES.map((s) => <button key={s} type="button" onClick={() => void enviar(s)}>{s}</button>)}
            </div>
          )}

          <form className="sup-form" onSubmit={submeter}>
            <label htmlFor="sup-campo" className="sup-oculto">Sua pergunta</label>
            <textarea
              id="sup-campo"
              ref={campo}
              rows={1}
              maxLength={2000}
              placeholder="Escreva sua pergunta…"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={teclas}
              disabled={enviando}
            />
            <button className="btn" type="submit" disabled={enviando || !texto.trim()}>{enviando ? 'Aguarde' : 'Enviar'}</button>
          </form>
        </section>
      )}
    </>
  )
}
