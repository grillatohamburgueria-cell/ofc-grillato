import { Link } from 'react-router-dom'
import { Card, ErrorBox, Loading, PageHead, Source, Stat } from '../../ui/components'
import { dateBR } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { OrigemAviso } from './comum'
import { carregarResumoSanitario } from './resumo'

export default function Resumo() {
  const st = useAsync(() => carregarResumoSanitario(new Date()), [])
  if (st.loading && !st.data) return <Loading />
  if (st.error) return <ErrorBox error={st.error} />
  if (!st.data) return null
  const { temperatura: t, limpeza: l, manutencao: m, documentos: d, origem, dia } = st.data
  return (
    <div className="op san">
      <PageHead title="Vigilância sanitária" sub={`O que a fiscalização costuma pedir, em dia. Dia de operação: ${dateBR(dia)}.`} />
      <OrigemAviso origem={origem} o_que="Os registros" />
      <div className="grid g4">
        <Link to="/sanitaria/temperatura" className="san-link">
          <Stat label="Temperaturas de hoje" value={`${t.feitas} de ${t.total}`} tone={t.atrasadas || t.fora ? 'bad' : t.pendentes ? undefined : 'good'}
            hint={t.total === 0 ? 'Cadastre os equipamentos' : [t.atrasadas && `${t.atrasadas} atrasada${t.atrasadas > 1 ? 's' : ''}`, t.fora && `${t.fora} fora da faixa`, t.pendentes && `${t.pendentes} a medir`].filter(Boolean).join(' · ') || 'Tudo medido'} />
        </Link>
        <Link to="/sanitaria/limpeza" className="san-link">
          <Stat label="Limpeza" value={`${l.feitasHoje} feita${l.feitasHoje === 1 ? '' : 's'} hoje`} tone={l.atrasadas ? 'bad' : l.paraHoje ? 'warn' : 'good'}
            hint={l.total === 0 ? 'Cadastre as tarefas' : `${l.atrasadas} atrasada${l.atrasadas === 1 ? '' : 's'} · ${l.paraHoje} para hoje`} />
        </Link>
        <Link to="/sanitaria/manutencao" className="san-link">
          <Stat label="Manutenção" value={m ? `${m.vencidas} vencida${m.vencidas === 1 ? '' : 's'}` : '—'} tone={m ? (m.vencidas ? 'bad' : m.perto ? 'warn' : 'good') : undefined}
            hint={m ? `${m.perto} perto de vencer${m.semData ? ` · ${m.semData} sem data` : ''}` : 'Só o gestor vê'} />
        </Link>
        <Link to="/sanitaria/documentos" className="san-link">
          <Stat label="Documentos" value={d ? `${d.vencidos} vencido${d.vencidos === 1 ? '' : 's'}` : '—'} tone={d ? (d.vencidos ? 'bad' : d.perto ? 'warn' : 'good') : undefined}
            hint={d ? `${d.perto} perto de vencer` : 'Só o gestor vê'} />
        </Link>
      </div>
      <Card title="Atalhos">
        <div className="op-botoes">
          <Link className="btn" to="/sanitaria/temperatura">Registrar temperatura</Link>
          <Link className="btn ghost" to="/sanitaria/limpeza">Marcar limpeza</Link>
          <Link className="btn ghost" to="/sanitaria/planilha">Planilha do mês (imprimir)</Link>
        </div>
        <Source>equipamentos_frio, leituras_temperatura, limpeza_tarefas, limpeza_registros, manutencoes, manutencoes_registros, documentos_validade.</Source>
      </Card>
    </div>
  )
}
