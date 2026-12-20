import type { AppModule } from '../../app/types'
import { FinCss } from './partes'
import Contas from './telas/Contas'
import Lancamentos from './telas/Lancamentos'
import PagarReceber from './telas/PagarReceber'
import Fluxo from './telas/Fluxo'

const comCss = (el: JSX.Element) => <><FinCss />{el}</>

const mod: AppModule = {
  id: 'financeiro',
  section: 'Financeiro',
  order: 1,
  routes: [
    { path: 'financeiro/contas', label: 'Contas e saldos', element: comCss(<Contas />) },
    { path: 'financeiro/lancamentos', label: 'Lançamentos', element: comCss(<Lancamentos />) },
    { path: 'financeiro/pagar-receber', label: 'Pagar e receber', element: comCss(<PagarReceber />) },
    { path: 'financeiro/fluxo', label: 'Fluxo de caixa', element: comCss(<Fluxo />) },
  ],
}
export default mod
