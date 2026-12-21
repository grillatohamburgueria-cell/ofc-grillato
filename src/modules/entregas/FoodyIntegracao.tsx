import { useState } from 'react'
import { useAsync } from '../../lib/useAsync'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source } from '../../ui/components'
import { carregarPainel, desvincular, MIGRACAO_FOODY, NOME_RESULTADO, NOME_STATUS, URL_WEBHOOK, vincular, type SemVinculo } from './foody'
import { curto, erroMsg, SoGestor, useGestor } from './ui'

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

function haQuanto(iso: string | null): string {
  if (!iso) return 'nunca'
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  if (min < 1) return 'agora há pouco'
  if (min < 60) return `há ${min} min`
  if (min < 48 * 60) return `há ${Math.round(min / 60)} h`
  return `há ${Math.round(min / 1440)} dias`
}

const TOM_RESULTADO: Record<string, 'ok' | 'warn' | 'red' | 'mute' | 'blue'> = {
  criada: 'ok', atualizada: 'ok', completou_manual: 'ok', entregador_sem_vinculo: 'warn', sem_pedido: 'warn', erro_aplicar: 'red', removida_cancelada: 'blue',
}

/** Gestor: liga o Foody Delivery ao sistema e vincula os entregadores. */
export default function FoodyIntegracao() {
  const { gestor } = useGestor()
  const st = useAsync(() => (gestor ? carregarPainel() : Promise.resolve(null)), [gestor])
  const [escolha, setEscolha] = useState<Record<string, string>>({})
  const [erro, setErro] = useState<string>()
  const [msg, setMsg] = useState<string>()
  const [copiado, setCopiado] = useState(false)

  if (!gestor) return <div className="ent"><PageHead title="Integração Foody" /><SoGestor /></div>
  if (st.loading && !st.data) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (!st.data) return null
  const { origem, ultimo, hoje, eventos, semVinculo, vinculos, motoboys } = st.data
  const nomeColab = (id: string) => motoboys.find((m) => m.id === id)?.nome ?? 'colaborador'

  const copiar = async () => {
    try { await navigator.clipboard.writeText(URL_WEBHOOK); setCopiado(true); setTimeout(() => setCopiado(false), 2500) } catch { setErro('Não foi possível copiar. Selecione o endereço e copie à mão.') }
  }
  const executar = async (fn: () => Promise<void>, ok: string) => {
    setErro(undefined); setMsg(undefined)
    try { await fn(); setMsg(ok); st.reload() } catch (e) { setErro(erroMsg(e)) }
  }
  const ligar = (s: SemVinculo) => {
    const c = escolha[s.nome]
    if (!c) return setErro(`Escolha quem é “${s.nome}” na equipe.`)
    void executar(() => vincular(s.nome, s.idFoody, c), `Pronto: “${s.nome}” agora é ${nomeColab(c)}. As entregas dele já foram lançadas.`)
  }

  return (
    <div className="ent">
      <PageHead title="Integração Foody" sub="O Foody Delivery avisa o sistema a cada entrega. Assim a tela de entregas já sabe quem levou cada pedido." />
      {origem === 'sem_migracao' && (
        <Notice tone="red">
          Esta tela ainda não funciona: falta aplicar a atualização do banco <code>{MIGRACAO_FOODY}</code>. Peça ao responsável pelo sistema; depois é só recarregar a página.
        </Notice>
      )}
      {origem === 'demo' && <Notice>Modo demonstração: avisos e nomes de exemplo.</Notice>}
      {erro && <Notice tone="red">{erro}</Notice>}
      {msg && <Notice tone="ok">{msg}</Notice>}

      <Card title="Situação">
        <div className="ent-resumo">
          <span>Último aviso: <b>{haQuanto(ultimo)}</b>{ultimo ? ` (${quando(ultimo)})` : ''}</span>
          <span><b>{hoje}</b> aviso(s) hoje</span>
          {semVinculo.length > 0 && <Badge tone="warn">{semVinculo.length} entregador(es) sem vínculo</Badge>}
          {origem === 'banco' && !ultimo && <Badge tone="warn">ainda não chegou nenhum aviso</Badge>}
        </div>
      </Card>

      {semVinculo.length > 0 && (
        <Card title="Entregadores do Foody sem vínculo" sub="O Foody mandou estes nomes, mas o sistema não sabe quem são na equipe. Escolha a pessoa: as entregas dela entram na hora.">
          <ul className="ent-lista">
            {semVinculo.map((s) => (
              <li key={s.nome}>
                <div className="ent-ped"><b>{s.nome}</b><small>{s.avisos} aviso(s) esperando · último {haQuanto(s.ultimo)}</small></div>
                <div className="ent-linha">
                  <select value={escolha[s.nome] ?? ''} onChange={(e) => setEscolha({ ...escolha, [s.nome]: e.target.value })} aria-label={`Quem é ${s.nome}`}>
                    <option value="">— quem é na equipe? —</option>
                    {motoboys.filter((m) => m.ativo).map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                  </select>
                  <button className="btn" onClick={() => ligar(s)}>Vincular</button>
                </div>
              </li>
            ))}
          </ul>
          {!motoboys.length && <p className="ent-mute">Nenhum entregador cadastrado. Cadastre em <a href="#/entregas/entregadores">Entregadores e regras</a>.</p>}
        </Card>
      )}

      <Card title="Últimos avisos recebidos" sub="Sem dados do cliente: nome, telefone e endereço são apagados antes de gravar.">
        {!eventos.length ? (
          <Empty>Nenhum aviso ainda. Depois de configurar o Foody (passo a passo abaixo), faça uma entrega de teste.</Empty>
        ) : (
          <ul className="ent-lista">
            {eventos.map((e) => (
              <li key={e.id} className={e.resultado && TOM_RESULTADO[e.resultado] === 'ok' ? 'feito' : ''}>
                <div className="ent-ped">
                  <b>{quando(e.eventoEm ?? e.recebidoEm)} · {NOME_STATUS[e.status] ?? e.status}</b>
                  <span>{e.entregador ?? 'entregador não informado'}{e.bairro ? ` · ${e.bairro}` : ''}{e.distanciaKm != null ? ` · ${String(e.distanciaKm).replace('.', ',')} km` : ''}</span>
                  <small>
                    {e.tipo ?? 'tipo não informado'} · pedido {e.pedidoDisplay ?? curto(e.pedidoExterno)}{e.numeroPedido ? ' · achou o pedido no Anota Aí' : ' · pedido não encontrado no Anota Aí'}
                  </small>
                  <details className="foody-dados">
                    <summary>Ver dados recebidos</summary>
                    <pre>{JSON.stringify(e.payload, null, 2).slice(0, 6000)}</pre>
                  </details>
                </div>
                {e.resultado && <Badge tone={TOM_RESULTADO[e.resultado] ?? 'mute'}>{NOME_RESULTADO[e.resultado] ?? e.resultado}</Badge>}
              </li>
            ))}
          </ul>
        )}
        <Source>{origem === 'demo' ? 'dados de exemplo (modo demonstração)' : 'foody_eventos (últimos 50)'}</Source>
      </Card>

      <Card title="Como ligar o Foody" sub="Faça uma vez só. Precisa do acesso de dono no Foody e no Supabase.">
        <ol className="foody-passos">
          <li>
            <b>Crie a senha do aviso no Supabase.</b> Em <i>Supabase → Edge Functions → Secrets</i>, crie o segredo <code>FOODY_WEBHOOK_TOKEN</code> com
            uma senha longa (pelo menos 16 letras e números, sem espaços). Anote: ela não aparece aqui no sistema por segurança.
          </li>
          <li>
            <b>No Foody,</b> abra <i>Menu → Minha conta → APIs e Hooks → Criar gatilho</i>.
          </li>
          <li>
            <b>Cole este endereço</b> no campo da URL:
            <div className="foody-url">
              <code>{URL_WEBHOOK}</code>
              <button className="btn ghost" onClick={copiar}>{copiado ? 'Copiado' : 'Copiar'}</button>
            </div>
          </li>
          <li><b>No campo do token,</b> cole a mesma senha do passo 1.</li>
          <li><b>Marque os eventos de entrega</b> (aceita, coletada/saiu, entregue, cancelada). Se houver opção “todos”, pode marcar.</li>
          <li><b>Faça uma entrega de teste</b> e volte aqui: o aviso aparece em “Últimos avisos recebidos”.</li>
        </ol>
        <p className="ent-mute">
          Se aparecer “Falta vincular o entregador”, é só escolher a pessoa em “Entregadores do Foody sem vínculo”. Entregas marcadas à mão na cozinha nunca são trocadas pelo Foody.
        </p>
      </Card>

      {vinculos.length > 0 && (
        <Card title="Entregadores já vinculados">
          <ul className="ent-lista">
            {vinculos.map((v) => (
              <li key={v.id} className="feito">
                <div className="ent-ped"><b>{v.nomeFoody}</b><span>é {nomeColab(v.colaboradorId)}</span></div>
                <button className="btn ghost" onClick={() => executar(() => desvincular(v.id), `Vínculo de “${v.nomeFoody}” removido.`)}>Remover</button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
