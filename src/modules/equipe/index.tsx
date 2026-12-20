import type { AppModule } from '../../app/types'
import Calendario from './Calendario'
import Pagamentos from './Pagamentos'
import Colaboradores from './Colaboradores'

const mod: AppModule = {
  id: 'equipe',
  section: 'Equipe',
  order: 3,
  routes: [
    { path: 'equipe/calendario', label: 'Calendário', element: <Calendario /> },
    { path: 'equipe/pagamentos', label: 'Pagamentos da equipe', element: <Pagamentos /> },
    { path: 'equipe/colaboradores', label: 'Colaboradores', element: <Colaboradores /> },
  ],
}
export default mod
