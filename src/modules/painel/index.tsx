import type { AppModule } from '../../app/types'
import './painel.css'
import Painel from './Painel'

const mod: AppModule = {
  id: 'painel',
  section: 'Operação',
  order: 10,
  routes: [{ path: 'painel/cozinha', label: 'Painel da cozinha (TV)', element: <Painel /> }],
}
export default mod
