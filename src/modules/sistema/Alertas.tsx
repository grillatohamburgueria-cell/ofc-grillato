import { useEffect, useState } from 'react'
import { useAuth } from '../../lib/auth'
import { useAsync } from '../../lib/useAsync'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source } from '../../ui/components'
import { haQuanto, ligado, opcoesDoPapel, situacao, type Prefs, type Situacao, type TipoAlerta } from './aparelho'
import * as api from './api'
import { cancelarAqui, infoAparelho, inscrever, inscricaoAtual, nomeSugerido, pedirPermissao } from './push'

type Msg = { tom: 'ok' | 'red' | 'info'; texto: string }

export default function Alertas() {
  const { demo, role } = useAuth()
  const lista = useAsync(api.meusAparelhos, [])
  const [info, setInfo] = useState(() => infoAparelho())
  const [endpointAqui, setEndpointAqui] = useState<string | null>(null)
  const [nome, setNome] = useState(() => nomeSugerido())
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<Msg>()

  useEffect(() => {
    if (demo) return
    inscricaoAtual().then((s) => setEndpointAqui(s?.endpoint ?? null)).catch(() => setEndpointAqui(null))
  }, [demo, lista.data])

  const sit: Situacao = situacao(info)
  const aparelhos = lista.data ?? []
  const esteAparelho = aparelhos.find((a) => a.endpoint === endpointAqui) ?? null

  async function ativar() {
    setBusy(true)
    setMsg(undefined)
    try {
      // A permissão precisa ser pedida logo após o toque (o iPhone recusa se vier depois de outra espera).
      const perm = await pedirPermissao()
      setInfo(infoAparelho())
      if (perm !== 'granted') {
        setMsg({ tom: 'red', texto: 'Sem permissão para notificações. Veja abaixo como liberar e tente de novo.' })
        return
      }
      const chave = await api.chavePublica()
      const dados = await inscrever(chave)
      await api.salvarInscricao(dados, nome)
      setEndpointAqui(dados.endpoint)
      lista.reload()
      setMsg({ tom: 'ok', texto: 'Pronto! Este aparelho vai receber os alertas. Toque em “Enviar teste” para conferir.' })
    } catch (e) {
      setMsg({ tom: 'red', texto: (e as Error).message || 'Não foi possível ativar.' })
    } finally {
      setBusy(false)
    }
  }

  async function desativarAqui() {
    if (!confirm('Parar de receber alertas neste aparelho?')) return
    setBusy(true)
    setMsg(undefined)
    try {
      const endpoint = await cancelarAqui()
      if (endpoint) await api.removerPorEndpoint(endpoint)
      setEndpointAqui(null)
      lista.reload()
      setMsg({ tom: 'ok', texto: 'Alertas desativados neste aparelho.' })
    } catch (e) {
      setMsg({ tom: 'red', texto: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  async function testar(id?: string) {
    setBusy(true)
    setMsg(undefined)
    try {
      const r = await api.enviarTeste(id)
      if (r.enviados > 0) setMsg({ tom: 'ok', texto: `Alerta de teste enviado para ${r.enviados} de ${r.total} aparelho${r.total === 1 ? '' : 's'}. Deve chegar em alguns segundos.${r.erros.length ? ' Problemas: ' + r.erros.join('; ') + '.' : ''}` })
      else setMsg({ tom: 'red', texto: r.erros.length ? r.erros.join('; ') : 'Nenhum alerta foi entregue.' })
      lista.reload()
    } catch (e) {
      setMsg({ tom: 'red', texto: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="si">
      <PageHead title="Alertas no celular" sub="Avisos no celular sobre contas, caixa, temperatura e prazos, mesmo com o sistema fechado. Sem custo e sem aplicativo de loja." />
      {demo && <Notice tone="info">Modo demonstração: os aparelhos abaixo são exemplos e nenhum alerta é enviado.</Notice>}
      {msg && <Notice tone={msg.tom}>{msg.texto}</Notice>}

      <Card title="Este aparelho">
        <EsteAparelho
          sit={sit} demo={demo} busy={busy} ativo={!!esteAparelho} nome={nome} setNome={setNome}
          ativar={ativar} desativar={desativarAqui} testar={() => testar(esteAparelho?.id)}
        />
      </Card>

      <Card title="Meus aparelhos" sub="Cada aparelho escolhe o que quer receber. Para parar de vez, remova o aparelho.">
        {lista.loading && !lista.data ? <Loading /> : lista.error ? <ErrorBox error={lista.error} /> : aparelhos.length === 0 ? (
          <Empty>Nenhum aparelho ativado ainda. Abra esta tela no celular e toque em “Ativar alertas neste aparelho”.</Empty>
        ) : (
          <ul className="si-lista">
            {aparelhos.map((a) => (
              <ItemAparelho key={a.id} a={a} papel={role} aqui={a.endpoint === endpointAqui} busy={busy}
                onTestar={() => testar(a.id)} onMudou={lista.reload} onErro={(t) => setMsg({ tom: 'red', texto: t })} />
            ))}
          </ul>
        )}
        <Source>push_inscricoes (só os seus aparelhos) · envio pela função alertas</Source>
      </Card>

      <Card title="Quando os alertas chegam">
        <ul className="si-texto">
          <li><b>8h10 e 18h10:</b> contas que vencem hoje ou amanhã, contas atrasadas, boleto novo no CNPJ, caixa dos próximos 7 dias, documentos vencendo, contagem de estoque e limpeza. Do dia 1 ao 7 de cada mês: relatório do iFood do mês anterior, se ainda não foi enviado.</li>
          <li><b>De hora em hora, das 10h às 23h:</b> temperatura fora da faixa e leitura atrasada (abertura depois das 19h).</li>
          <li>O mesmo aviso não se repete no mesmo dia. Uma conta atrasada volta a avisar no dia seguinte.</li>
          <li>Quem é da cozinha recebe só temperatura e limpeza. Gestores recebem tudo.</li>
          <li>O caixa considera só o saldo das contas da empresa menos as contas a pagar. Vendas e repasses que ainda vão cair não entram, por prudência.</li>
        </ul>
      </Card>
    </div>
  )
}

function EsteAparelho(p: {
  sit: Situacao; demo: boolean; busy: boolean; ativo: boolean; nome: string; setNome: (n: string) => void
  ativar: () => void; desativar: () => void; testar: () => void
}) {
  if (p.demo) return <p className="si-p">No sistema de verdade, aqui aparece o botão “Ativar alertas neste aparelho”.</p>
  if (p.sit === 'ios_antigo') {
    return <Notice tone="red">Este iPhone está com uma versão antiga do iOS. Os alertas só funcionam a partir do iOS 16.4. Atualize em Ajustes → Geral → Atualização de Software.</Notice>
  }
  if (p.sit === 'ios_instalar') return <PassosIphone />
  if (p.sit === 'sem_suporte') {
    return <Notice tone="red">Este navegador não recebe alertas. No Android, use o Chrome; no computador, Chrome, Edge ou Firefox; no iPhone, o Safari (veja os passos para instalar).</Notice>
  }
  if (p.sit === 'bloqueado') {
    return (
      <Notice tone="red">
        As notificações deste site estão bloqueadas neste aparelho. Para liberar: no Android, toque no cadeado ao lado do endereço → Permissões → Notificações → Permitir.
        No iPhone (app instalado): Ajustes → Notificações → Grillato → Permitir. No computador: cadeado ao lado do endereço → Notificações → Permitir. Depois, recarregue esta página.
      </Notice>
    )
  }
  if (p.ativo) {
    return (
      <div className="si-acoes">
        <p className="si-p"><Badge tone="ok">Ativo</Badge> Este aparelho recebe alertas. Escolha quais em “Meus aparelhos”.</p>
        <div className="si-botoes">
          <button className="btn" disabled={p.busy} onClick={p.testar}>Enviar teste</button>
          <button className="btn ghost" disabled={p.busy} onClick={p.desativar}>Desativar neste aparelho</button>
        </div>
      </div>
    )
  }
  return (
    <div className="si-acoes">
      <label className="field si-nome"><span>Nome deste aparelho</span>
        <input value={p.nome} maxLength={60} onChange={(e) => p.setNome(e.target.value)} placeholder="Ex.: Celular do Rafael" />
      </label>
      <div className="si-botoes">
        <button className="btn" disabled={p.busy || !p.nome.trim()} onClick={p.ativar}>{p.busy ? 'Ativando…' : 'Ativar alertas neste aparelho'}</button>
      </div>
      <p className="si-dica">O aparelho vai perguntar se pode mostrar notificações: toque em <b>Permitir</b>.</p>
    </div>
  )
}

function PassosIphone() {
  return (
    <div className="si-acoes">
      <Notice tone="info">No iPhone, os alertas só funcionam com o GRILLATO instalado na Tela de Início (iOS 16.4 ou mais novo). Leva um minuto:</Notice>
      <ol className="si-passos">
        <li>Abra este site no <b>Safari</b> (não funciona pelo Chrome nem por link dentro do WhatsApp).</li>
        <li>Toque no botão <b>Compartilhar</b> (o quadrado com a seta para cima, na barra de baixo).</li>
        <li>Role a lista e toque em <b>Adicionar à Tela de Início</b> → <b>Adicionar</b>.</li>
        <li>Feche o Safari e abra o <b>Grillato</b> pelo ícone novo na Tela de Início.</li>
        <li>Entre com seu e-mail e senha, vá em <b>Sistema → Alertas no celular</b> e toque em <b>Ativar alertas neste aparelho</b>.</li>
        <li>Quando o iPhone perguntar, toque em <b>Permitir</b>.</li>
      </ol>
    </div>
  )
}

function ItemAparelho(p: { a: api.Aparelho; papel: string | null; aqui: boolean; busy: boolean; onTestar: () => void; onMudou: () => void; onErro: (t: string) => void }) {
  const [prefs, setPrefs] = useState<Prefs>(p.a.prefs ?? {})
  const [salvando, setSalvando] = useState(false)

  async function alternar(t: TipoAlerta) {
    const novo = { ...prefs, [t]: !ligado(prefs, t) }
    setPrefs(novo)
    setSalvando(true)
    try { await api.salvarPrefs(p.a.id, novo) } catch (e) { setPrefs(prefs); p.onErro((e as Error).message) } finally { setSalvando(false) }
  }
  async function renomear() {
    const n = prompt('Novo nome do aparelho', p.a.aparelho)
    if (n == null) return
    try { await api.renomear(p.a.id, n); p.onMudou() } catch (e) { p.onErro((e as Error).message) }
  }
  async function remover() {
    if (!confirm(`Remover “${p.a.aparelho}”? Ele para de receber alertas.`)) return
    try { await api.remover(p.a.id); p.onMudou() } catch (e) { p.onErro((e as Error).message) }
  }

  return (
    <li className="si-item">
      <div className="si-item-topo">
        <div>
          <b>{p.a.aparelho}</b> {p.aqui && <Badge tone="blue">este aparelho</Badge>}
          <div className="si-meta">
            Ativado {haQuanto(p.a.created_at)} · último alerta entregue: {haQuanto(p.a.last_ok)}
            {p.a.ultimo_erro && <> · <span className="si-erro">último problema: {p.a.ultimo_erro}</span></>}
          </div>
        </div>
        <div className="si-botoes">
          <button className="btn ghost" disabled={p.busy} onClick={p.onTestar}>Enviar teste</button>
          <button className="btn ghost" onClick={renomear}>Renomear</button>
          <button className="btn ghost" onClick={remover}>Remover</button>
        </div>
      </div>
      <div className="si-prefs" aria-busy={salvando}>
        {opcoesDoPapel(p.papel).map((o) => (
          <label key={o.tipo} className="si-pref">
            <input type="checkbox" checked={ligado(prefs, o.tipo)} onChange={() => alternar(o.tipo)} />
            <span><b>{o.nome}</b><small>{o.quando}</small></span>
          </label>
        ))}
      </div>
    </li>
  )
}
