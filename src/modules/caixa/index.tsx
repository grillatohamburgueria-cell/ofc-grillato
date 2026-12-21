import type { AppModule } from '../../app/types'
import '../entregas/entregas.css'
import './caixa.css'
import Fechamento from './Fechamento'
import Historico from './Historico'

const mod: AppModule = {
  id: 'caixa',
  section: 'Operação',
  order: 8.5,
  routes: [
    { path: 'caixa/fechamento', label: 'Fechamento de caixa', element: <Fechamento /> },
    { path: 'caixa/historico', label: 'Histórico do caixa', element: <Historico /> },
  ],
}
export default mod
