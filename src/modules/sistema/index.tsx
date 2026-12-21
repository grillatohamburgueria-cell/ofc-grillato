import type { AppModule } from '../../app/types'
import './sistema.css'
import Alertas from './Alertas'
import Copias from './Copias'

const mod: AppModule = {
  id: 'sistema',
  section: 'Sistema',
  order: 91,
  routes: [
    { path: 'sistema/alertas', label: 'Alertas no celular', element: <Alertas /> },
    { path: 'sistema/copias', label: 'Cópias de segurança', element: <Copias /> },
  ],
}
export default mod
