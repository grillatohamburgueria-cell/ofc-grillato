// Aviso do relatório mensal do iFood para a tela inicial (Diagnóstico).
// Do dia 1 ao 7: lembrete do mês anterior. Depois: atrasado. Também lista meses fechados que faltam.
import { Link } from 'react-router-dom'
import { Notice } from '../../../ui/components'
import { today } from '../../../lib/format'
import { useAsync } from '../../../lib/useAsync'
import { competenciasImportadas } from './api'
import { lembreteIfood, mesesFaltando, nomeMes } from './relatorio'

export function AvisoRelatorioIfood() {
  const hoje = today()
  const st = useAsync(competenciasImportadas, [])
  if (!st.data) return null // carregando, ou tabela ainda não existe: não mostra nada
  const lembrete = lembreteIfood(hoje, st.data)
  const outros = mesesFaltando(hoje, st.data, 3).filter((m) => m !== lembrete?.mes)
  if (!lembrete && !outros.length) return null
  return (
    <div style={{ marginTop: 14 }}>
      <Notice tone={lembrete?.urgente ? 'red' : undefined}>
        {lembrete && <strong>{lembrete.texto} </strong>}
        {outros.length > 0 && <>{lembrete ? 'Também faltam: ' : 'Faltam os relatórios do iFood de: '}<strong>{outros.map(nomeMes).join(', ')}</strong>. </>}
        <Link to="/financeiro/ifood">Enviar relatório do iFood</Link>
      </Notice>
    </div>
  )
}
