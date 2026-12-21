import { useState } from 'react'
import { money } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { Badge, Card, Empty, ErrorBox, Loading, Notice, PageHead, Source, Stat } from '../../ui/components'
import { carregarPeriodo, conferencia } from './api'
import { comparativoTaxa, faixasOrdenadas, sugerirTaxas, type FaixaKm } from './regras'
import { intervaloDe, OrigemAviso, PeriodoSel, SoGestor, useGestor, type Intervalo } from './ui'

const FAIXAS_PADRAO: FaixaKm[] = [{ ateKm: 2, valor: 0 }, { ateKm: 4, valor: 0 }, { ateKm: 6, valor: 0 }, { ateKm: 9, valor: 0 }]

/** Gestor: taxa de entrega cobrada do cliente x o que foi pago ao motoboy, e sugestão de taxa. */
export default function Relatorio() {
  const { gestor } = useGestor()
  const [per, setPer] = useState<Intervalo>(() => intervaloDe('30d'))
  const [agrupar, setAgrupar] = useState<'bairro' | 'km'>('bairro')
  const st = useAsync(async () => (gestor ? Promise.all([carregarPeriodo(per.ini, per.fim), conferencia(per.ini, per.fim)]) : null), [per.ini, per.fim, gestor])

  if (!gestor) return <div className="ent"><PageHead title="Taxa x custo de entrega" /><SoGestor /></div>
  if (st.loading && !st.data) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (!st.data) return null
  const [p, conf] = st.data
  const { origem, entregas, regras } = p
  const cmp = comparativoTaxa(entregas, regras)
  // Faixas: as da regra por km, se houver; senão faixas de referência (só para agrupar).
  const faixasRegra = faixasOrdenadas(regras.find((r) => r.modo === 'km')?.faixasKm ?? [])
  const faixas = faixasRegra.length ? faixasRegra : FAIXAS_PADRAO
  const sugestoes = sugerirTaxas(entregas, regras, { agrupar, faixas })
  const marcados = new Set(entregas.map((e) => e.numeroPedido).filter(Boolean))
  const semMarca = conf.pedidosComEntrega == null ? null : conf.refs.filter((r) => !marcados.has(r)).length
  const semDistancia = entregas.filter((e) => e.quemEntregou === 'loja' && e.distanciaKm == null).length

  return (
    <div className="ent">
      <PageHead title="Taxa x custo de entrega" sub="Quanto os clientes pagaram de taxa de entrega e quanto foi pago aos motoboys. Quem cobre a diferença?" />
      <OrigemAviso origem={origem} />
      {origem !== 'sem_migracao' && (
        <>
          <Card><PeriodoSel valor={per} onChange={setPer} padrao="30d" /></Card>
          <div className="grid g4">
            <Stat label="Taxa cobrada dos clientes" value={money(cmp.taxaCobrada)} hint={`${cmp.entregasLoja} entrega(s) feitas pela loja`} />
            <Stat label="Custo com motoboy" value={money(cmp.custo)} hint="entregas + diárias, pela regra de cada um" />
            <Stat
              label={cmp.diferenca == null ? 'Diferença' : cmp.diferenca > 0 ? 'A loja banca' : 'A taxa cobre e sobra'}
              value={cmp.diferenca == null ? '—' : money(Math.abs(cmp.diferenca))}
              tone={cmp.diferenca == null ? undefined : cmp.diferenca > 0 ? 'bad' : 'good'}
              hint={cmp.diferenca == null ? 'faltam dados (veja abaixo)' : cmp.diferenca > 0 ? 'sai da margem dos lanches' : 'taxa maior que o custo'}
            />
            <Stat label="Por entrega: custo x taxa" value={`${money(cmp.custoMedio)} x ${money(cmp.taxaMedia)}`} hint="média do período" />
          </div>
          {(cmp.semCusto > 0 || cmp.semTaxa > 0 || (semMarca ?? 0) > 0) && (
            <Notice>
              <b>O que falta para o número ficar completo:</b>
              <ul className="ent-ul">
                {(semMarca ?? 0) > 0 && <li>{semMarca} pedido(s) com entrega sem marcação de quem entregou (marque em <a href="#/entregas/dia">Entregas do dia</a>).</li>}
                {cmp.semCusto > 0 && <li>{cmp.semCusto} entrega(s) sem custo calculável (entregador sem regra, ou sem distância/bairro na tabela).</li>}
                {cmp.semTaxa > 0 && <li>{cmp.semTaxa} entrega(s) sem a taxa cobrada registrada.</li>}
              </ul>
            </Notice>
          )}
          <p className="ent-mute">
            {cmp.entregasPlataforma} entrega(s) foram feitas pelo entregador do iFood e não entram na conta.
            {conf.extratoEntregas != null && <> No extrato, as saídas classificadas como “Entregas e motoboy” no período somam {money(conf.extratoEntregas)} (para conferir).</>}
          </p>

          <Card
            title="Sugestão de taxa de entrega"
            sub="SUGESTÃO para cobrir o custo médio do motoboy (diária dividida pelas entregas do dia), arredondada para cima em R$ 0,50. Não é o preço em uso; decida antes de mudar no Anota Aí/iFood."
          >
            <div className="tabs" role="tablist">
              <button role="tab" aria-selected={agrupar === 'bairro'} onClick={() => setAgrupar('bairro')}>Por bairro</button>
              <button role="tab" aria-selected={agrupar === 'km'} onClick={() => setAgrupar('km')}>Por distância</button>
            </div>
            {agrupar === 'km' && !faixasRegra.length && <Notice tone="info">Faixas de referência (2, 4, 6 e 9 km). A distância é em linha reta da loja até o endereço: cadastre o local da loja em Entregadores e regras.</Notice>}
            {agrupar === 'km' && semDistancia > 0 && <Notice>{semDistancia} entrega(s) sem distância (local da loja não cadastrado ou pedido sem coordenada).</Notice>}
            {!sugestoes.length ? <Empty>Nenhuma entrega feita pela loja no período.</Empty> : (
              <div className="scroll">
                <table>
                  <thead><tr><th>{agrupar === 'bairro' ? 'Bairro' : 'Distância'}</th><th className="r">Sugestão</th><th className="r">Taxa média hoje</th><th className="r">Custo médio</th><th className="r">Entregas</th></tr></thead>
                  <tbody>
                    {sugestoes.map((s) => {
                      const abaixo = s.sugestao != null && s.taxaMediaCobrada != null && s.taxaMediaCobrada < s.sugestao
                      return (
                        <tr key={s.grupo}>
                          <td>{s.grupo}</td>
                          <td className="r">{s.poucosDados ? <Badge tone="mute">poucos dados</Badge> : <b className={abaixo ? 'ent-red' : ''}>{money(s.sugestao)}</b>}</td>
                          <td className="r">{money(s.taxaMediaCobrada)}</td>
                          <td className="r">{money(s.custoMedio)}</td>
                          <td className="r">{s.entregas}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <Source>{origem === 'demo' ? 'dados de exemplo (modo demonstração)' : 'entregas, entregas_regras, anotaai_eventos (pedidos com entrega), extrato_bancario (grupo entregas)'}</Source>
          </Card>
        </>
      )}
    </div>
  )
}
