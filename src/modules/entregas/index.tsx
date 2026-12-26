import type { AppModule } from '../../app/types'
import './entregas.css'
import EntregasDia from './EntregasDia'
import Pagar from './Pagar'
import Relatorio from './Relatorio'
import Entregadores from './Entregadores'
import FoodyIntegracao from './FoodyIntegracao'
import ImportarFoody from './ImportarFoody'
import TaxasBairro from './TaxasBairro'

const mod: AppModule = {
  id: 'entregas',
  section: 'Operação',
  order: 8,
  routes: [
    { path: 'entregas/dia', label: 'Entregas do dia', element: <EntregasDia /> },
    { path: 'entregas/pagar', label: 'Pagar entregadores', element: <Pagar /> },
    { path: 'entregas/relatorio', label: 'Taxa x custo de entrega', element: <Relatorio /> },
    { path: 'entregas/taxas', label: 'Taxas por bairro', element: <TaxasBairro /> },
    { path: 'entregas/entregadores', label: 'Entregadores e regras', element: <Entregadores /> },
    { path: 'entregas/foody', label: 'Integração Foody', element: <FoodyIntegracao /> },
    { path: 'entregas/importar', label: 'Importar relatório Foody', element: <ImportarFoody /> },
  ],
}
export default mod
