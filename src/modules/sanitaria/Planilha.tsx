import { useState } from 'react'
import { Card, Empty, ErrorBox, Loading, PageHead, Source } from '../../ui/components'
import { dateBR } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { listar, listarLeituras, type Equipamento, type Leitura } from './api'
import { AreaImpressao, horaCurta, imprimir, OrigemAviso, textoMes, ultimosMeses } from './comum'
import { diaOperacao, diasDoMes, NOME_TIPO, textoFaixa, textoTemp, ultimaLeitura, type Turno } from './regras'

async function carregar(mes: string) {
  const dias = diasDoMes(mes)
  const [eq, le] = await Promise.all([listar('equipamentos_frio', [], 'ordem'), listarLeituras(dias[0], dias.at(-1)!)])
  // Entra quem está ativo ou teve leitura no mês (equipamento removido continua na planilha antiga).
  const comLeitura = new Set(le.itens.map((l) => l.equipamento_id))
  return { equipamentos: eq.itens.filter((e) => e.ativo || comLeitura.has(e.id)), leituras: le.itens, origem: eq.origem, bloqueado: eq.bloqueado || le.bloqueado }
}

export default function Planilha() {
  const hoje = diaOperacao(new Date())
  const [mes, setMes] = useState(hoje.slice(0, 7))
  const st = useAsync(() => carregar(mes), [mes])

  return (
    <div className="op san">
      <PageHead title="Planilha de temperatura" sub="Registro do mês no formato da folha de papel que a fiscalização pede: uma página por equipamento." actions={st.data?.equipamentos.length ? <button className="btn" onClick={() => imprimir('portrait')}>Imprimir</button> : undefined} />
      <Card>
        <label className="field" style={{ maxWidth: 280 }}><span>Mês</span>
          <select value={mes} onChange={(e) => setMes(e.target.value)}>
            {ultimosMeses(hoje).map((m) => <option key={m} value={m}>{textoMes(m)}</option>)}
          </select>
        </label>
      </Card>
      {st.loading && !st.data ? <Loading /> : st.error ? <ErrorBox error={st.error} /> : st.data && (
        <>
          <OrigemAviso origem={st.data.origem} bloqueado={st.data.bloqueado} o_que="As leituras" />
          {!st.data.equipamentos.length ? <Empty>Nenhum equipamento cadastrado. Cadastre em Temperaturas → Editar equipamentos.</Empty> : st.data.equipamentos.map((e) => (
            <Card key={e.id} title={e.nome} sub={`${NOME_TIPO[e.tipo]} · faixa ${textoFaixa({ min: e.temp_min, max: e.temp_max })}`}>
              <div className="scroll"><Folha e={e} mes={mes} leituras={st.data!.leituras} /></div>
            </Card>
          ))}
          <Source>leituras_temperatura (a leitura mais nova de cada turno; as anteriores do mesmo turno aparecem na coluna de ação corretiva).</Source>
          <AreaImpressao>
            {st.data.equipamentos.map((e) => (
              <section key={e.id} className="san-folha">
                <h1>Controle de temperatura — {e.nome}</h1>
                <p>Estabelecimento: Grillato Hamburgueria · Mês: {textoMes(mes)} · {NOME_TIPO[e.tipo]} · Faixa aceitável: {textoFaixa({ min: e.temp_min, max: e.temp_max })}</p>
                <Folha e={e} mes={mes} leituras={st.data!.leituras} />
                <p className="san-assina">Responsável técnico: ____________________________ &nbsp; Visto: __________ &nbsp; Data: ___/___/______</p>
              </section>
            ))}
          </AreaImpressao>
        </>
      )}
    </div>
  )
}

function Folha({ e, mes, leituras }: { e: Equipamento; mes: string; leituras: Leitura[] }) {
  const cel = (dia: string, t: Turno) => {
    const l = ultimaLeitura(leituras, e.id, dia, t)
    if (!l) return <><td /><td /><td /></>
    return <><td className={`r ${l.fora_faixa ? 'san-ruim' : ''}`}>{textoTemp(l.valor)}{l.fora_faixa ? ' *' : ''}</td><td>{horaCurta(l.registrado_em)}</td><td>{l.feito_por}</td></>
  }
  const acoes = (dia: string) => {
    const doDia = leituras.filter((l) => l.equipamento_id === e.id && l.data === dia && (l.acao_corretiva || l.fora_faixa))
    return doDia.map((l) => `${l.turno === 'abertura' ? 'Ab.' : 'Fe.'} ${textoTemp(l.valor)}: ${l.acao_corretiva ?? '(sem ação registrada)'}`).join(' | ')
  }
  return (
    <table className="san-tabela">
      <thead>
        <tr><th rowSpan={2}>Dia</th><th colSpan={3}>Abertura</th><th colSpan={3}>Fechamento</th><th rowSpan={2}>Ação corretiva (quando fora da faixa)</th></tr>
        <tr><th className="r">°C</th><th>Hora</th><th>Responsável</th><th className="r">°C</th><th>Hora</th><th>Responsável</th></tr>
      </thead>
      <tbody>
        {diasDoMes(mes).map((d) => (
          <tr key={d}><td>{dateBR(d).slice(0, 5)}</td>{cel(d, 'abertura')}{cel(d, 'fechamento')}<td className="san-acao-cel">{acoes(d)}</td></tr>
        ))}
      </tbody>
    </table>
  )
}
