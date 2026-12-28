import type { AppModule } from '../../app/types'
import './estoque.css'
import Saldo from './Saldo'
import Contagem from './Contagem'
import EntradaRapida from './EntradaRapida'
import Producao from './Producao'
import Perdas from './Perdas'
import CmvReal from './CmvReal'
import Parados from './Parados'
import Codigos from './Codigos'

const mod: AppModule = {
  id: 'estoque',
  section: 'Estoque e compras',
  order: 6,
  routes: [
    { path: 'estoque/saldo', label: 'Saldo de estoque', element: <Saldo /> },
    { path: 'estoque/contagem', label: 'Contagem', element: <Contagem /> },
    { path: 'estoque/entrada', label: 'Entrada rápida', element: <EntradaRapida /> },
    { path: 'estoque/producao', label: 'Produção (molhos)', element: <Producao /> },
    { path: 'estoque/perdas', label: 'Perdas e desperdício', element: <Perdas /> },
    { path: 'estoque/cmv-real', label: 'CMV real x teórico', element: <CmvReal /> },
    { path: 'estoque/parados', label: 'Giro e parados', element: <Parados /> },
    { path: 'estoque/codigos', label: 'Códigos de barras', element: <Codigos /> },
  ],
}
export default mod
