import type { AppModule } from '../../app/types'
import './contas.css'
import Boletos from './Boletos'
import NovoBoleto from './NovoBoleto'

const mod: AppModule = {
  id: 'contas',
  section: 'Financeiro',
  order: 1,
  routes: [
    { path: 'financeiro/boletos', label: 'Boletos e contas', element: <Boletos /> },
    { path: 'financeiro/boletos/novo', label: 'Novo boleto', element: <NovoBoleto />, hidden: true },
  ],
}
export default mod
