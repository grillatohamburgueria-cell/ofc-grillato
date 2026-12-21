import type { AppModule } from '../../app/types'
import './cmv.css'
import Fichas from './Fichas'
import FichaDetalhe from './FichaDetalhe'
import Calculadora from './Calculadora'
import Insumos from './Insumos'

const mod: AppModule = {
  id: 'cmv',
  section: 'CMV e cardápio',
  order: 4,
  routes: [
    { path: 'cmv/fichas', label: 'Fichas técnicas', element: <Fichas /> },
    { path: 'cmv/fichas/:id', label: 'Ficha técnica', element: <FichaDetalhe />, hidden: true },
    { path: 'cmv/calculadora', label: 'Calculadora de CMV e preço', element: <Calculadora /> },
    { path: 'cmv/insumos', label: 'Insumos', element: <Insumos /> },
  ],
}
export default mod
