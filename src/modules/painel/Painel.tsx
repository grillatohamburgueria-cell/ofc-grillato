import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { isDemo } from '../../lib/demo'
import { addDays, dateBR, parseYmd as parseDia } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { qtd, useBaseCmv } from '../cmv/ui'
import { carregarVendas } from '../operacao/api'
import { arredondarParaCima, mediaMesmoDiaSemana, sugerirProducao } from '../operacao/regras'
import { carregarResumoSanitario } from '../sanitaria/resumo'
import { diaOperacao, textoFaixa, textoTemp } from '../sanitaria/regras'
import { carregarChecklistDia, carregarPedidosDia } from './api'
import { progressoChecklist, resumirPedidos, ultimaHora } from './regras'

const ATUALIZA_MS = 60_000
const CATEGORIAS_PREPARO = new Set(['carne', 'molho', 'vegetal', 'queijo', 'pão', 'pao', 'tempero'])
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

/** Hora que muda a cada segundo, isolada para não redesenhar o painel inteiro. */
function Relogio() {
  const [agora, setAgora] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setAgora(new Date()), 1000); return () => clearInterval(t) }, [])
  return (
    <div className="pn-relogio" aria-live="off">
      <b>{agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</b>
      <span>{agora.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}</span>
    </div>
  )
}

/** Mantém a tela do tablet acesa enquanto o painel está aberto (quando o navegador deixa). */
function useTelaAcesa() {
  useEffect(() => {
    type Trava = { release: () => Promise<void> }
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Trava> } }
    let trava: Trava | null = null
    const pedir = () => { if (document.visibilityState === 'visible') nav.wakeLock?.request('screen').then((t) => { trava = t }).catch(() => { /* sem permissão */ }) }
    pedir()
    document.addEventListener('visibilitychange', pedir)
    return () => { document.removeEventListener('visibilitychange', pedir); void trava?.release().catch(() => {}) }
  }, [])
}

function Bloco({ titulo, children, className = '', alerta }: { titulo: string; children: ReactNode; className?: string; alerta?: boolean }) {
  return <section className={`pn-bloco ${className} ${alerta ? 'alerta' : ''}`}><h2>{titulo}</h2>{children}</section>
}
const Falha = ({ e }: { e: string }) => <p className="pn-vazio">Não deu para carregar ({e}). Tenta de novo em 1 minuto.</p>

export default function Painel() {
  const [tick, setTick] = useState(0)
  const [atualizado, setAtualizado] = useState(() => new Date())
  useTelaAcesa()
  useEffect(() => {
    document.body.classList.add('pn-aberto')
    const t = setInterval(() => { setTick((x) => x + 1); setAtualizado(new Date()) }, ATUALIZA_MS)
    return () => { clearInterval(t); document.body.classList.remove('pn-aberto') }
  }, [])
  const agora = useMemo(() => new Date(), [tick]) // eslint-disable-line react-hooks/exhaustive-deps
  const dia = diaOperacao(agora)

  const pedidos = useAsync(() => carregarPedidosDia(dia, agora), [tick])
  const check = useAsync(() => carregarChecklistDia(dia, agora), [tick])
  const san = useAsync(() => carregarResumoSanitario(agora, false), [tick])

  const resumo = pedidos.data ? resumirPedidos(pedidos.data) : null
  const maxHora = Math.max(1, ...(resumo?.porHora.map((h) => h.n) ?? []))
  const prog = check.data ? progressoChecklist(check.data.itens, check.data.feitos) : null
  const tela = () => { const el = document.documentElement; if (document.fullscreenElement) void document.exitFullscreen(); else void el.requestFullscreen?.().catch(() => {}) }

  return (
    <div className="pn" role="region" aria-label="Painel da cozinha">
      <header className="pn-topo">
        <div className="pn-marca"><i>G</i><div><b>Painel da cozinha</b><span>Dia de operação {dateBR(dia)} · atualiza a cada minuto (última: {atualizado.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })})</span></div></div>
        {isDemo() && <div className="pn-demo">DADOS DE EXEMPLO</div>}
        <Relogio />
        <div className="pn-botoes">
          <button onClick={tela}>Tela cheia</button>
          <Link to="/">Sair do painel</Link>
        </div>
      </header>

      <div className="pn-grade">
        <Bloco titulo="Pedidos hoje" className="pn-pedidos">
          {pedidos.error && !pedidos.data ? <Falha e={pedidos.error} /> : !resumo ? <p className="pn-vazio">Carregando…</p> : (
            <>
              <div className="pn-numeros">
                <div className="pn-num grande"><b>{resumo.validos}</b><span>pedidos</span></div>
                <div className="pn-num"><b>{ultimaHora(pedidos.data!, agora)}</b><span>na última hora</span></div>
                <div className={`pn-num ${resumo.cancelados ? 'ruim' : ''}`}><b>{resumo.cancelados}</b><span>cancelado{resumo.cancelados === 1 ? '' : 's'}</span></div>
              </div>
              <ul className="pn-canais">
                {!resumo.porCanal.length && <li className="pn-vazio">Nenhum pedido ainda.</li>}
                {resumo.porCanal.map((c) => <li key={c.canal}><span>{c.canal}</span><b>{c.n}</b></li>)}
              </ul>
              {resumo.porHora.length > 0 && (
                <div className="pn-horas" aria-label="Pedidos por hora">
                  {resumo.porHora.map((h) => (
                    <div key={h.hora} className="pn-hora"><span className="pn-barra" style={{ height: `${(100 * h.n) / maxHora}%` }}><b>{h.n}</b></span><small>{h.hora}h</small></div>
                  ))}
                </div>
              )}
            </>
          )}
        </Bloco>

        <Bloco titulo="Temperaturas" className="pn-temp" alerta={!!san.data && (san.data.temperatura.atrasadas > 0 || san.data.temperatura.fora > 0)}>
          {san.error && !san.data ? <Falha e={san.error} /> : !san.data ? <p className="pn-vazio">Carregando…</p> : !san.data.temperatura.equipamentos.length ? (
            <p className="pn-vazio">Nenhum equipamento cadastrado em Vigilância sanitária → Temperaturas.</p>
          ) : (
            <>
              <p className="pn-sub">{san.data.temperatura.feitas} de {san.data.temperatura.total} leituras do dia · {san.data.temperatura.atrasadas ? <b className="ruim">{san.data.temperatura.atrasadas} atrasada{san.data.temperatura.atrasadas > 1 ? 's' : ''}</b> : 'nenhuma atrasada'}</p>
              <ul className="pn-lista">
                {san.data.temperatura.equipamentos.map(({ e, turno, situacao, ultima }) => (
                  <li key={e.id} className={situacao}>
                    <span><b>{e.nome}</b><small>{turno === 'abertura' ? 'Abertura' : 'Fechamento'} · {textoFaixa({ min: e.temp_min, max: e.temp_max })}</small></span>
                    <span className="pn-val">{ultima ? textoTemp(ultima.valor) : situacao === 'atrasada' ? 'ATRASADA' : 'medir'}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Bloco>

        <Bloco titulo="Checklist e limpeza" className="pn-check">
          {check.error && !check.data ? <Falha e={check.error} /> : !prog ? <p className="pn-vazio">Carregando…</p> : (
            <>
              {(['abertura', 'fechamento'] as const).map((t) => {
                const p = prog[t]
                const pct = p.total ? Math.round((100 * p.feitos) / p.total) : 0
                return (
                  <div key={t} className="pn-prog">
                    <div><span>{t === 'abertura' ? 'Abertura' : 'Fechamento'}</span><b>{p.total ? `${p.feitos}/${p.total}` : '—'}</b></div>
                    <span className="pn-trilho"><span className={pct === 100 ? 'cheio' : ''} style={{ width: `${pct}%` }} /></span>
                  </div>
                )
              })}
              {!check.data!.itens.length && <p className="pn-vazio">Checklist sem itens (Operação → Checklist do turno).</p>}
            </>
          )}
          {san.data && san.data.limpeza.total > 0 && (
            <div className="pn-limpeza">
              <span>Limpeza</span>
              <b className={san.data.limpeza.atrasadas ? 'ruim' : ''}>{san.data.limpeza.atrasadas} atrasada{san.data.limpeza.atrasadas === 1 ? '' : 's'}</b>
              <b>{san.data.limpeza.paraHoje} para hoje</b>
              <b className="bom">{san.data.limpeza.feitasHoje} feita{san.data.limpeza.feitasHoje === 1 ? '' : 's'}</b>
            </div>
          )}
        </Bloco>

        <Producao dia={dia} />
      </div>
      <footer className="pn-pe">Fonte: pedidos (só canal, situação e hora), checklist da Operação, Vigilância sanitária e fichas técnicas. Sem dados de clientes.</footer>
    </div>
  )
}

/** Resumo da "Produção do dia" do módulo Operação (média do mesmo dia da semana × fichas, +10%). */
function Producao({ dia }: { dia: string }) {
  const base = useBaseCmv()
  const vendas = useAsync(() => carregarVendas(addDays(dia, -7 * 8)), [dia])
  const calc = useMemo(() => {
    if (!vendas.data || !base.idx) return null
    const m = mediaMesmoDiaSemana(vendas.data, parseDia(dia).getDay(), dia, 8)
    return { dias: m.dias.length, sug: sugerirProducao(m.medias, base.idx.porProduto, 0.1) }
  }, [vendas.data, base.idx, dia])
  const erro = base.error ?? vendas.error
  const idx = base.idx
  const linhas: { nome: string; q: string }[] = []
  if (calc && idx) {
    for (const p of [...calc.sug.preparos].sort((a, b) => b.porcoes - a.porcoes)) linhas.push({ nome: idx.produtos.get(p.produtoId)?.nome ?? 'Preparo', q: `${Math.ceil(p.porcoes)} porções` })
    for (const s of [...calc.sug.insumos].sort((a, b) => b.total - a.total)) {
      const i = idx.insumos.get(s.insumoId)
      if (!CATEGORIAS_PREPARO.has((i?.categoria ?? '').toLowerCase())) continue
      linhas.push({ nome: i?.nome ?? 'Insumo', q: qtd(arredondarParaCima(s.total, i?.unidadeUso ?? ''), i?.unidadeUso) })
    }
  }
  return (
    <Bloco titulo={`Produção do dia (${DIAS[parseDia(dia).getDay()]})`} className="pn-prod">
      {erro ? <Falha e={erro} /> : !calc ? <p className="pn-vazio">Carregando…</p> : !calc.dias ? (
        <p className="pn-vazio">Sem vendas nas últimas 8 {DIAS[parseDia(dia).getDay()]}s: sem sugestão.</p>
      ) : (
        <>
          <p className="pn-sub">Média de {calc.dias} {DIAS[parseDia(dia).getDay()]}{calc.dias > 1 ? 's' : ''} + 10% de folga</p>
          <ul className="pn-lista">
            {linhas.slice(0, 9).map((l) => <li key={l.nome}><span><b>{l.nome}</b></span><span className="pn-val">{l.q}</span></li>)}
          </ul>
          {linhas.length > 9 && <p className="pn-sub">+{linhas.length - 9} itens em Operação → Produção do dia</p>}
        </>
      )}
    </Bloco>
  )
}
