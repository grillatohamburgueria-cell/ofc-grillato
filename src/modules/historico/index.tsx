import type { AppModule } from '../../app/types'
import './historico.css'
import Historico from './Historico'

const mod: AppModule = {
  id: 'historico',
  section: 'Sistema',
  order: 90,
  routes: [{ path: 'sistema/historico', label: 'Histórico de mudanças', element: <Historico /> }],
}
export default mod
