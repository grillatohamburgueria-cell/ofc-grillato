import type { AppModule } from '../../app/types'
import '../operacao/operacao.css'
import './sanitaria.css'
import Resumo from './Resumo'
import Temperatura from './Temperatura'
import Planilha from './Planilha'
import Limpeza from './Limpeza'
import Manutencao from './Manutencao'
import Documentos from './Documentos'

const mod: AppModule = {
  id: 'sanitaria',
  section: 'Operação',
  order: 9,
  routes: [
    { path: 'sanitaria', label: 'Vigilância sanitária', element: <Resumo /> },
    { path: 'sanitaria/temperatura', label: 'Temperaturas', element: <Temperatura /> },
    { path: 'sanitaria/limpeza', label: 'Limpeza', element: <Limpeza /> },
    { path: 'sanitaria/manutencao', label: 'Manutenção', element: <Manutencao /> },
    { path: 'sanitaria/documentos', label: 'Documentos e validades', element: <Documentos /> },
    { path: 'sanitaria/planilha', label: 'Planilha de temperatura', element: <Planilha />, hidden: true },
  ],
}
export default mod
