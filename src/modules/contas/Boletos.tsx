import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source, Stat } from '../../ui/components'
import { useAsync } from '../../lib/useAsync'
import { dateBR, money, today } from '../../lib/format'
import { isDemo } from '../../lib/demo'
import * as api from './api'
import { formatarLinha } from './boleto'
import {
  agrupar, diasDeAtraso, ehCartao, ehInativa, diasEntre, indicadores, lerValor, sugerirPagamentos, valorEstimado,
  type Conta, type Movimento, type Sugestao,
} from './regras'

type Aba = 'a_vencer' | 'vencidos' | 'pagos' | 'inativas'
type Aviso = { tom: 'ok' | 'red' | 'info'; texto: ReactNode } | null

const FORMA: Record<string, string> = { cartao_credito: 'Cartão de crédito', boleto: 'Boleto', pix: 'Pix' }
const nomeForma = (f: string | null) => (f ? FORMA[f] ?? f : null)

const ORIGEM: Record<string, string> = {
  manual: 'Cadastro manual', boleto_foto: 'Foto do boleto', boleto_pdf: 'PDF do boleto', linha_digitavel: 'Linha digitável',
  nf: 'Nota fiscal', fixo: 'Conta fixa (valor estimado)', equipe: 'Equipe', email_dda: 'Boleto no CNPJ (e-mail)', fatura_cartao: 'Fatura de cartão',
}

export default function Boletos() {
  const demo = isDemo()
  const hoje = today()
  const { data, error, loading, reload } = useAsync(api.carregar, [])
  const [aba, setAba] = useState<Aba>('a_vencer')
  const [aviso, setAviso] = useState<Aviso>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [ignoradas, setIgnoradas] = useState<Set<string>>(new Set())

  // Tempo real: qualquer mudança em contas_a_pagar recarrega (agrupando rajadas).
  const reloadRef = useRef(reload)
  reloadRef.current = reload
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined
    const parar = api.ouvirMudancas(() => { clearTimeout(t); t = setTimeout(() => reloadRef.current(), 400) })
    return () => { clearTimeout(t); parar() }
  }, [])

  const contas = data?.contas ?? []
  const grupos = useMemo(() => agrupar(contas, hoje), [contas, hoje])
  const ind = useMemo(() => indicadores(contas, hoje), [contas, hoje])
  const sugestoes = useMemo(() => sugerirPagamentos(contas, data?.extrato ?? []), [contas, data?.extrato])
  const extratoPorId = useMemo(() => new Map((data?.extrato ?? []).map((m) => [m.id, m])), [data?.extrato])

  async function agir(chave: string, fn: () => Promise<unknown>, ok?: ReactNode) {
    setOcupado(chave)
    setAviso(null)
    try {
      await fn()
      if (ok) setAviso({ tom: 'ok', texto: <>{ok}{demo && ' (demonstração: nada foi gravado no banco)'}</> })
      reload()
    } catch (e) {
      setAviso({ tom: 'red', texto: `Não deu certo: ${(e as Error).message}` })
    } finally {
      setOcupado(null)
    }
  }

  const gerarFixas = () => agir('fixas', async () => {
    const n = await api.gerarFixas()
    setAviso({ tom: n ? 'ok' : 'info', texto: demo ? 'No modo demonstração as contas fixas não são geradas.' : n ? `${n} conta(s) fixa(s) criada(s) para este mês e o próximo.` : 'As contas fixas deste mês e do próximo já estavam criadas.' })
  })
  const reconferir = () => agir('reconf', async () => {
    const r = await api.reconferir()
    setAviso({ tom: r.baixadas ? 'ok' : 'info', texto: demo ? 'No modo demonstração a conferência com o extrato não é feita.' : `${r.baixadas} conta(s) baixada(s) pelo extrato. ${r.atrasadas} conta(s) passaram para vencidas.` })
  })

  const lista = aba === 'a_vencer' ? grupos.aVencer : aba === 'vencidos' ? grupos.vencidos : aba === 'inativas' ? grupos.inativas : grupos.pagos
  const cartao = aba === 'a_vencer' ? grupos.cartaoAVencer : aba === 'vencidos' ? grupos.cartaoVencidos : []
  const proximos = aba === 'a_vencer' ? lista.filter((c) => diasEntre(hoje, c.data_vencimento) <= 7) : []
  const depois = aba === 'a_vencer' ? lista.filter((c) => diasEntre(hoje, c.data_vencimento) > 7) : []

  const item = (c: Conta) => (
    <ItemConta
      key={c.id} c={c} hoje={hoje} bancos={data?.bancos ?? []} ocupado={ocupado === c.id}
      sugestao={ignoradas.has(c.id) ? undefined : sugestoes.get(c.id)}
      mov={c.extrato_id ? extratoPorId.get(c.extrato_id) : undefined}
      onIgnorar={() => setIgnoradas((s) => new Set(s).add(c.id))}
      agir={(fn, ok) => agir(c.id, fn, ok)}
    />
  )

  return (
    <div className="ct">
      <PageHead
        title="Boletos e contas"
        sub="Tudo o que a Grillato tem para pagar: boletos, contas fixas e parcelas. Pagamentos que aparecem no extrato dão baixa sozinhos."
        actions={<>
          <Link className="btn" to="/financeiro/boletos/novo">+ Novo boleto</Link>
          <button className="btn ghost" onClick={gerarFixas} disabled={ocupado === 'fixas'}>{ocupado === 'fixas' ? 'Gerando…' : 'Gerar contas fixas do mês'}</button>
          <button className="btn ghost" onClick={reconferir} disabled={ocupado === 'reconf'}>{ocupado === 'reconf' ? 'Conferindo…' : 'Reconferir com o extrato'}</button>
        </>}
      />
      {demo && <Notice tone="info">Dados de exemplo. Com login, esta tela mostra as contas reais e atualiza sozinha quando algo muda.</Notice>}
      {aviso && <Notice tone={aviso.tom}>{aviso.texto}</Notice>}
      {loading && !data && <Loading />}
      {error && <ErrorBox error={error} />}
      {data && (
        <>
          <div className="grid g4">
            <Stat label="A vencer em 7 dias" value={money(ind.vencer7)} tone={ind.qtd7 ? 'warn' : undefined} hint={`${ind.qtd7} conta(s)`} />
            <Stat label="A vencer em 30 dias" value={money(ind.vencer30)} hint={`${ind.qtd30} conta(s)${ind.estimadas30 ? ` · ${ind.estimadas30} com valor estimado` : ''}`} />
            <Stat label="Vencido" value={money(ind.vencido)} tone={ind.qtdVencido ? 'bad' : 'good'} hint={ind.qtdVencido ? `${ind.qtdVencido} conta(s) sem pagamento registrado` : 'Nada vencido'} />
            <Stat label="Pago no mês" value={money(ind.pagoMes)} hint={`${ind.qtdPagoMes} conta(s) pagas em ${hoje.slice(5, 7)}/${hoje.slice(0, 4)}`} />
          </div>
          {ind.qtdCartao > 0 && (
            <p className="ct-nota">Fora destes totais: {money(ind.cartaoAberto)} em {ind.qtdCartao} parcela(s) no cartão de crédito, que são pagas na fatura.</p>
          )}

          <div className="tabs ct-tabs" role="tablist">
            {([
              ['a_vencer', 'A vencer', grupos.aVencer.length + grupos.cartaoAVencer.length],
              ['vencidos', 'Vencidos', grupos.vencidos.length + grupos.cartaoVencidos.length],
              ['pagos', 'Pagos', grupos.pagos.length],
              ...(grupos.inativas.length || aba === 'inativas' ? [['inativas', 'Inativas', grupos.inativas.length]] as [Aba, string, number][] : []),
            ] as [Aba, string, number][]).map(([a, t, n]) => (
              <button key={a} role="tab" aria-selected={aba === a} onClick={() => setAba(a)}>
                {t} <span className={`ct-cont ${a === 'vencidos' && n ? 'red' : ''}`}>{n}</span>
              </button>
            ))}
          </div>

          {aba === 'a_vencer' && (
            lista.length === 0 ? <Empty>Nenhuma conta a vencer. Cadastre um boleto ou gere as contas fixas do mês.</Empty> : (
              <>
                {proximos.length > 0 && <Secao titulo="Próximos 7 dias" total={proximos.reduce((s, c) => s + c.valor, 0)}>{proximos.map(item)}</Secao>}
                {depois.length > 0 && <Secao titulo="Depois" total={depois.reduce((s, c) => s + c.valor, 0)}>{depois.map(item)}</Secao>}
              </>
            )
          )}
          {aba === 'vencidos' && (
            lista.length === 0 ? <Empty>Nenhum boleto vencido sem pagamento.</Empty> : (
              <Secao titulo="Vencidos sem pagamento registrado" total={lista.reduce((s, c) => s + c.valor, 0)} tom="red">
                {lista.map(item)}
              </Secao>
            )
          )}
          {aba === 'pagos' && (
            lista.length === 0 ? <Empty>Nenhum pagamento nos últimos 60 dias.</Empty> : (
              <Secao titulo="Pagos nos últimos 60 dias" total={lista.reduce((s, c) => s + c.valor, 0)}>{lista.map(item)}</Secao>
            )
          )}
          {aba === 'inativas' && (
            lista.length === 0 ? <Empty>Nenhuma conta pausada. Use “Ainda não ativo” numa conta para pausá-la até começar a pagar.</Empty> : (
              <>
                <Notice tone="info">Contas pausadas não contam como vencidas nem entram na projeção de caixa. Quando você começar a pagar de verdade, clique em “Ativar”.</Notice>
                <Secao titulo="Contas pausadas (ainda não ativas)" total={lista.reduce((s, c) => s + c.valor, 0)}>{lista.map(item)}</Secao>
              </>
            )
          )}

          {cartao.length > 0 && (
            <Card
              className="ct-cartao"
              title="No cartão de crédito"
              sub="Compras parceladas no cartão não são boleto: são pagas junto com a fatura. Marque as parcelas que já entraram numa fatura paga."
              right={aba === 'vencidos' && cartao.length > 1 ? (
                <button className="btn ghost" disabled={ocupado === 'cartao-todas'} onClick={() => {
                  if (!confirm(`Marcar as ${cartao.length} parcelas vencidas como pagas na fatura?`)) return
                  void agir('cartao-todas', async () => { for (const c of cartao) await api.marcarPago(c.id, c.data_vencimento, null) }, `${cartao.length} parcelas marcadas como pagas na fatura.`)
                }}>Todas pagas na fatura</button>
              ) : undefined}
            >
              <div className="ct-lista">{cartao.map(item)}</div>
            </Card>
          )}
          <Source>
            contas_a_pagar, extrato_bancario, contas_bancarias, fornecedores. Baixa automática: saída no extrato com o mesmo valor (até R$ 0,05) entre 5 dias antes e 10 dias depois do vencimento.
            {demo && ' Modo demonstração: números de exemplo, não são da Grillato.'}
          </Source>
        </>
      )}
    </div>
  )
}

function Secao({ titulo, total, tom, children }: { titulo: string; total: number; tom?: 'red'; children: ReactNode }) {
  return (
    <section className="ct-secao">
      <h2 className={tom === 'red' ? 'red' : ''}><span>{titulo}</span><span className="num">{money(total)}</span></h2>
      <div className="ct-lista">{children}</div>
    </section>
  )
}

type Modo = null | 'pagar' | 'editar'

function ItemConta({ c, hoje, bancos, sugestao, mov, ocupado, onIgnorar, agir }: {
  c: Conta; hoje: string; bancos: api.ContaBancaria[]; sugestao?: Sugestao; mov?: Movimento; ocupado: boolean
  onIgnorar: () => void; agir: (fn: () => Promise<unknown>, ok?: ReactNode) => void
}) {
  const [modo, setModo] = useState<Modo>(null)
  const [dataPag, setDataPag] = useState(hoje)
  const [banco, setBanco] = useState('')
  const [valorTxt, setValorTxt] = useState('')
  const [venc, setVenc] = useState(c.data_vencimento)
  const [copiado, setCopiado] = useState<'ok' | 'erro' | null>(null)

  const pago = c.status === 'pago'
  const inativa = ehInativa(c)
  const cartao = ehCartao(c)
  const atraso = !pago && !inativa ? diasDeAtraso(c, hoje) : 0
  const faltam = diasEntre(hoje, c.data_vencimento)
  const estimado = valorEstimado(c)
  const valorNovo = lerValor(valorTxt)

  async function copiar() {
    try {
      await navigator.clipboard.writeText(c.linha_digitavel ?? '')
      setCopiado('ok')
    } catch {
      setCopiado('erro')
    }
    setTimeout(() => setCopiado(null), 2500)
  }

  const classe = ['ct-item', inativa ? 'inativa' : pago ? 'pago' : atraso > 0 ? (cartao ? 'proximo' : 'vencido') : faltam <= 7 ? 'proximo' : ''].join(' ')
  return (
    <article className={classe}>
      <div className="ct-topo">
        <div className="ct-info">
          <div className="ct-nome">{c.descricao}</div>
          <div className="ct-meta">
            {[c.fornecedor && c.fornecedor !== c.descricao ? c.fornecedor : null, nomeForma(c.forma_pagamento), `vence ${dateBR(c.data_vencimento)}`].filter(Boolean).join(' · ')}
          </div>
          <div className="ct-selos">
            {!pago && atraso > 0 && cartao && <Badge tone="warn">Fatura de {c.data_vencimento.slice(5, 7)}/{c.data_vencimento.slice(0, 4)}: confirme se foi paga</Badge>}
            {!pago && atraso > 0 && !cartao && <Badge tone="red">{atraso === 1 ? '1 dia de atraso' : `${atraso} dias de atraso`}</Badge>}
            {!pago && !inativa && atraso === 0 && faltam === 0 && <Badge tone="warn">Vence hoje</Badge>}
            {!pago && !inativa && faltam > 0 && faltam <= 7 && <Badge tone="warn">{faltam === 1 ? 'Vence amanhã' : `Vence em ${faltam} dias`}</Badge>}
            {inativa && <Badge tone="mute">Pausada — ainda não ativa</Badge>}
            {estimado && <Badge tone="blue">Valor estimado</Badge>}
            {pago && c.pago_automaticamente && <Badge tone="ok">Baixa automática pelo extrato</Badge>}
            {pago && !c.pago_automaticamente && c.extrato_id && <Badge tone="ok">Confirmado no extrato</Badge>}
            {pago && !c.extrato_id && <Badge tone="mute">{cartao ? 'Paga na fatura' : 'Marcado à mão'}</Badge>}
            {c.origem && ORIGEM[c.origem] && <span className="ct-origem">{ORIGEM[c.origem]}</span>}
          </div>
        </div>
        <div className="ct-valor">
          <span className={`num ${!pago && atraso > 0 && !cartao ? 'red' : ''}`}>{money(c.valor)}</span>
          {pago && <span className="ct-pagoem">pago em {dateBR(c.data_pagamento)}</span>}
        </div>
      </div>

      {estimado && <p className="ct-dica">Valor do plano de custos fixos. Quando chegar a conta, ajuste em “Editar”.</p>}

      {pago && mov && (
        <div className="ct-extrato">
          <span>Extrato:</span> {dateBR(mov.data)} · {mov.descricao ?? 'sem descrição'} · <b className="num">{money(-mov.valor)}</b>{mov.conta ? ` · ${mov.conta}` : ''}
        </div>
      )}

      {c.linha_digitavel && !pago && (
        <div className="ct-linha">
          <code>{formatarLinha(c.linha_digitavel)}</code>
          <button className="btn ghost ct-mini" onClick={copiar}>{copiado === 'ok' ? 'Copiada ✓' : 'Copiar linha'}</button>
          {copiado === 'erro' && <span className="ct-erro">Não foi possível copiar: selecione a linha e copie.</span>}
        </div>
      )}

      {sugestao && !pago && (
        <div className="ct-sugestao" role="group" aria-label="Pagamento encontrado no extrato">
          <div>
            Parece pago em <b>{dateBR(sugestao.mov.data)}</b> ({money(sugestao.valorReal)}{sugestao.mov.conta ? `, ${sugestao.mov.conta}` : ''}) — confirmar?
            <div className="ct-sug-det">
              {sugestao.mov.descricao}
              {sugestao.diferenca !== 0 && ` · ${sugestao.diferenca > 0 ? '+' : ''}${money(sugestao.diferenca)} em relação ao previsto; o valor será ajustado para o valor pago`}
            </div>
          </div>
          <div className="ct-acoes">
            <button className="btn" disabled={ocupado} onClick={() => agir(() => api.confirmarSugestao(c, sugestao), `“${c.descricao}” marcada como paga em ${dateBR(sugestao.mov.data)}.`)}>Confirmar</button>
            <button className="btn ghost" onClick={onIgnorar}>Não é esse</button>
          </div>
        </div>
      )}

      {modo === 'pagar' && (
        <form className="ct-form" onSubmit={(e) => { e.preventDefault(); agir(() => api.marcarPago(c.id, dataPag, banco || null), `“${c.descricao}” marcada como paga.`); setModo(null) }}>
          <label className="field">Data do pagamento<input type="date" value={dataPag} max={hoje} onChange={(e) => setDataPag(e.target.value)} required /></label>
          <label className="field">Conta usada (opcional)
            <select value={banco} onChange={(e) => setBanco(e.target.value)}>
              <option value="">— não informar —</option>
              {bancos.map((b) => <option key={b.id} value={b.id}>{b.nome}{b.pessoal ? ' (pessoal)' : ''}</option>)}
            </select>
          </label>
          <div className="ct-acoes"><button className="btn" disabled={ocupado || !dataPag}>Confirmar pagamento</button><button type="button" className="btn ghost" onClick={() => setModo(null)}>Voltar</button></div>
        </form>
      )}

      {modo === 'editar' && (
        <form className="ct-form" onSubmit={(e) => {
          e.preventDefault()
          if (valorNovo == null || valorNovo <= 0) return
          agir(() => api.editar(c, valorNovo, venc), `“${c.descricao}” atualizada.`)
          setModo(null)
        }}>
          <label className="field">Valor (R$)<input inputMode="decimal" value={valorTxt} onChange={(e) => setValorTxt(e.target.value)} required /></label>
          <label className="field">Vencimento<input type="date" value={venc} onChange={(e) => setVenc(e.target.value)} required /></label>
          {valorTxt && (valorNovo == null || valorNovo <= 0) && <span className="ct-erro">Informe um valor maior que zero.</span>}
          <div className="ct-acoes"><button className="btn" disabled={ocupado || valorNovo == null || valorNovo <= 0 || !venc}>Salvar</button><button type="button" className="btn ghost" onClick={() => setModo(null)}>Voltar</button></div>
        </form>
      )}

      {modo === null && (
        <div className="ct-acoes">
          {!pago && !inativa && cartao && (
            <button className="btn" disabled={ocupado} onClick={() => agir(() => api.marcarPago(c.id, c.data_vencimento < hoje ? c.data_vencimento : hoje, null), `“${c.descricao}” marcada como paga na fatura.`)}>Paga na fatura</button>
          )}
          {!pago && !inativa && !cartao && <button className="btn" disabled={ocupado} onClick={() => { setDataPag(hoje); setModo('pagar') }}>Marcar como pago</button>}
          {inativa && <button className="btn" disabled={ocupado} onClick={() => agir(() => api.reativar(c), `“${c.descricao}” ativada. Agora ela entra nos totais e no caixa.`)}>Ativar</button>}
          {!pago && <button className="btn ghost" disabled={ocupado} onClick={() => { setValorTxt(String(c.valor).replace('.', ',')); setVenc(c.data_vencimento); setModo('editar') }}>Editar</button>}
          {pago && <button className="btn ghost" disabled={ocupado} onClick={() => agir(() => api.desfazerPagamento(c), `Pagamento de “${c.descricao}” desfeito.`)}>Desfazer pagamento</button>}
          {!pago && !inativa && (
            <button className="btn ghost" disabled={ocupado} onClick={() => {
              if (confirm(`Pausar “${c.descricao}”? Ela some dos vencidos e do caixa até você clicar em “Ativar”. Use isso para contas do plano que você ainda não começou a pagar.`)) agir(() => api.inativar(c.id), `“${c.descricao}” pausada (ainda não ativa).`)
            }}>Ainda não ativo</button>
          )}
          <Link className="ct-hist" to={`/sistema/historico?tabela=contas_a_pagar&id=${encodeURIComponent(c.id)}`}>Histórico deste item</Link>
          {!pago && (
            <button className="btn ghost ct-cancelar" disabled={ocupado} onClick={() => {
              if (confirm(`Cancelar “${c.descricao}” (${money(c.valor)})? Ela sai da lista de contas a pagar.`)) agir(() => api.cancelar(c.id), `“${c.descricao}” cancelada.`)
            }}>Cancelar conta</button>
          )}
        </div>
      )}
    </article>
  )
}
