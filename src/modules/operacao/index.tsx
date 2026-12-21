import type { AppModule } from '../../app/types'
import './operacao.css'
import Etiquetas from './Etiquetas'
import Checklist from './Checklist'
import Producao from './Producao'
import Lote from './Lote'

const mod: AppModule = {
  id: 'operacao',
  section: 'Operação',
  order: 5,
  routes: [
    { path: 'operacao/etiquetas', label: 'Etiquetas', element: <Etiquetas /> },
    { path: 'operacao/checklist', label: 'Checklist do turno', element: <Checklist /> },
    { path: 'operacao/producao', label: 'Produção do dia', element: <Producao /> },
    { path: 'operacao/lote', label: 'Receita em lote', element: <Lote /> },
  ],
}
export default mod
