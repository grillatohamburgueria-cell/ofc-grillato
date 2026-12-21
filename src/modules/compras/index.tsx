import type { AppModule } from '../../app/types'
import './compras.css'
import Fornecedores, { FornecedorDetalhe } from './Fornecedores'
import Notas from './Notas'
import NotaDetalhe from './NotaDetalhe'
import Importar from './Importar'
import Precos from './Precos'
import ListaCompras from './ListaCompras'
import Pedidos, { PedidoDetalhe } from './Pedidos'
import Recebimento from './Recebimento'

const mod: AppModule = {
  id: 'compras',
  section: 'Estoque e compras',
  order: 7,
  routes: [
    { path: 'compras/lista', label: 'Lista de compras', element: <ListaCompras /> },
    { path: 'compras/pedidos', label: 'Pedidos de compra', element: <Pedidos /> },
    { path: 'compras/pedidos/:id', label: 'Pedido', element: <PedidoDetalhe />, hidden: true },
    { path: 'compras/recebimento', label: 'Recebimento', element: <Recebimento /> },
    { path: 'compras/notas', label: 'Notas de entrada', element: <Notas /> },
    { path: 'compras/notas/importar', label: 'Importar nota', element: <Importar />, hidden: true },
    { path: 'compras/notas/:id', label: 'Nota', element: <NotaDetalhe />, hidden: true },
    { path: 'compras/precos', label: 'Comparar preços', element: <Precos /> },
    { path: 'compras/fornecedores', label: 'Fornecedores', element: <Fornecedores /> },
    { path: 'compras/fornecedores/:id', label: 'Fornecedor', element: <FornecedorDetalhe />, hidden: true },
  ],
}
export default mod
