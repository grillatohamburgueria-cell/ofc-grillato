import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, Empty, ErrorBox, Loading, Notice, PageHead, Source } from '../../ui/components'
import { addDays, dateBR, number, parseYmd, today } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { useBaseCmv, qtd } from '../cmv/ui'
import { carregarVendas } from './api'
import { arredondarParaCima, mediaMesmoDiaSemana, sugerirProducao } from './regras'

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
/** Categorias de insumo que a cozinha prepara antes do turno. As outras (embalagem, bebida, limpeza) ficam escondidas por padrão. */
const CATEGORIAS_PREPARO = new Set(['carne', 'molho', 'vegetal', 'queijo', 'pão', 'pao', 'tempero'])

export default function Producao() {
  const hoje = today()
  const [dia, setDia] = useState(parseYmd(hoje).getDay())
  const [semanas, setSemanas] = useState(8)
  const [folga, setFolga] = useState(10)
  const [tudo, setTudo] = useState(false)
  const base = useBaseCmv()
  const vendas = useAsync(() => carregarVendas(addDays(hoje, -7 * 12)), [hoje])

  // Loja fechada hoje (sem venda nesse dia da semana)? Mostra o próximo dia com histórico.
  const ajustado = useRef(false)
  const [pulou, setPulou] = useState<number | null>(null)
  useEffect(() => {
    if (ajustado.current || !vendas.data) return
    ajustado.current = true
    const hojeDia = parseYmd(hoje).getDay()
    if (mediaMesmoDiaSemana(vendas.data, hojeDia, hoje, semanas).dias.length) return
    for (let k = 1; k < 7; k++) {
      const d = (hojeDia + k) % 7
      if (mediaMesmoDiaSemana(vendas.data, d, hoje, semanas).dias.length) { setDia(d); setPulou(hojeDia); return }
    }
  }, [vendas.data, hoje, semanas])

  const calc = useMemo(() => {
    if (!vendas.data || !base.idx) return null
    const m = mediaMesmoDiaSemana(vendas.data, dia, hoje, semanas)
    return { ...m, sug: sugerirProducao(m.medias, base.idx.porProduto, folga / 100) }
  }, [vendas.data, base.idx, dia, semanas, folga, hoje])

  if ((base.loading && !base.data) || (vendas.loading && !vendas.data)) return <Loading />
  if (base.error || vendas.error) return <ErrorBox error={(base.error ?? vendas.error)!} />
  if (!calc || !base.idx) return null
  const idx = base.idx

  const nomeP = (id: string) => idx.produtos.get(id)?.nome ?? 'Produto não encontrado'
  const medias = [...calc.medias].filter(([, m]) => m > 0).sort((a, b) => b[1] - a[1])
  const insumos = calc.sug.insumos
    .map((s) => ({ s, i: idx.insumos.get(s.insumoId) }))
    .filter(({ i }) => tudo || CATEGORIAS_PREPARO.has((i?.categoria ?? '').toLowerCase()))
    .sort((a, b) => (a.i?.categoria ?? '').localeCompare(b.i?.categoria ?? '') || b.s.total - a.s.total)

  return (
    <div className="op">
      <PageHead title="Produção do dia" sub="Sugestão do que deixar pronto, pela média de vendas do mesmo dia da semana e pelas fichas técnicas. É uma estimativa: ajuste pelo movimento que você espera (feriado, chuva, promoção)." />
      <Card>
        <div className="op-form">
          <label className="field"><span>Dia da semana</span>
            <select value={dia} onChange={(e) => setDia(Number(e.target.value))}>
              {DIAS.map((d, i) => <option key={d} value={i}>{d}{i === parseYmd(hoje).getDay() ? ' (hoje)' : ''}</option>)}
            </select>
          </label>
          <label className="field"><span>Olhar as últimas</span>
            <select value={semanas} onChange={(e) => setSemanas(Number(e.target.value))}>
              {[4, 8, 12].map((s) => <option key={s} value={s}>{s} semanas</option>)}
            </select>
          </label>
          <label className="field"><span>Folga de segurança</span>
            <select value={folga} onChange={(e) => setFolga(Number(e.target.value))}>
              {[0, 10, 20, 30].map((f) => <option key={f} value={f}>{f === 0 ? 'sem folga' : `+${f}%`}</option>)}
            </select>
          </label>
        </div>
        {pulou != null && pulou !== dia ? <p className="op-legenda">Não houve venda em nenhuma {DIAS[pulou]} recente (loja fechada?): mostrando {DIAS[dia]}, o próximo dia com movimento.</p> : null}
        <p className="op-legenda">
          {calc.dias.length
            ? <>Média de {calc.dias.length} {DIAS[dia]}{calc.dias.length > 1 ? 's' : ''} com venda ({calc.dias.map(dateBR).join(', ')}). Dias sem nenhuma venda (loja fechada) não entram na média.</>
            : <>Não houve venda em nenhuma {DIAS[dia]} nas últimas {semanas} semanas.</>}
        </p>
      </Card>

      {!calc.dias.length ? <Empty>Sem histórico para esse dia da semana: não há como sugerir produção.</Empty> : (
        <>
          <Card title="Sugestão: o que preparar" sub={`Inclui a folga de ${folga}%. Quantidades por porção conforme as fichas técnicas.`}
            right={<label className="op-check-in"><input type="checkbox" checked={tudo} onChange={(e) => setTudo(e.target.checked)} /> Mostrar embalagens e bebidas</label>}>
            {calc.sug.preparos.length > 0 && (
              <>
                <h3 className="op-h3">Preparos da casa</h3>
                <ul className="op-lista">
                  {calc.sug.preparos.sort((a, b) => b.porcoes - a.porcoes).map((p) => (
                    <li key={p.produtoId}>
                      <span><b>{nomeP(p.produtoId)}</b><small className="op-sub"><Link to={`/operacao/lote?produto=${p.produtoId}&n=${Math.ceil(p.porcoes)}`}>ver receita para esse lote</Link></small></span>
                      <span className="op-qtd">≈ {Math.ceil(p.porcoes)} porções</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <h3 className="op-h3">Ingredientes</h3>
            {!insumos.length ? <Empty>Nada para preparar nas categorias de cozinha.</Empty> : (
              <ul className="op-lista">
                {insumos.map(({ s, i }) => {
                  const u = i?.unidadeUso ?? ''
                  return (
                    <li key={s.insumoId}>
                      <span>
                        <b>{i?.nome ?? 'Insumo não encontrado'}</b>
                        <small className="op-sub">
                          {i?.categoria ?? 'Sem categoria'}
                          {u !== 'un' && s.porcoes.length > 0 && <> · {s.porcoes.map((p) => `${Math.ceil(p.quantidade)} × ${qtd(p.tamanho, u)}`).join(' + ')}</>}
                        </small>
                      </span>
                      <span className="op-qtd">{qtd(arredondarParaCima(s.total, u), u)}</span>
                    </li>
                  )
                })}
              </ul>
            )}
            {calc.sug.semFicha.length > 0 && <Notice>Não entram na conta (sem ficha técnica): {calc.sug.semFicha.map(nomeP).join(', ')}.</Notice>}
          </Card>
          <Card title={`Média de vendas na ${DIAS[dia]}`} sub="Unidades por dia, sem a folga">
            <ul className="op-lista compacta">
              {medias.map(([id, m]) => <li key={id}><span>{nomeP(id)}</span><span className="op-qtd">{number(Math.round(m * 10) / 10)}</span></li>)}
            </ul>
            <Source>itens_pedido e pedidos (somente leitura), fichas_tecnicas, insumos. Sugestão = média × (1 + folga) × quantidade na ficha.</Source>
          </Card>
        </>
      )}
    </div>
  )
}
