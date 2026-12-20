import type { AppModule } from '../../app/types'
import Painel from './Painel'
import Buraco from './Buraco'
import Alertas from './Alertas'
import CausaRaiz from './CausaRaiz'
import Simulador from './Simulador'

const mod: AppModule = {
  id: 'diagnostico',
  section: 'Diagnóstico',
  order: 0,
  routes: [
    { path: '', label: 'Diagnóstico financeiro', element: <Painel /> },
    { path: 'diagnostico/buraco', label: 'Buraco de caixa', element: <Buraco /> },
    { path: 'diagnostico/alertas', label: 'Alertas', element: <Alertas /> },
    { path: 'diagnostico/causa-raiz', label: 'Causa raiz', element: <CausaRaiz /> },
    { path: 'diagnostico/simulador', label: 'Simulador', element: <Simulador /> },
  ],
}
export default mod
