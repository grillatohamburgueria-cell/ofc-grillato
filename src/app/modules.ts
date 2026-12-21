import type { AppModule } from './types'
import diagnostico from '../modules/diagnostico'
import financeiro from '../modules/financeiro'
import conciliacao from '../modules/conciliacao'
import contas from '../modules/contas'
import equipe from '../modules/equipe'
import cmv from '../modules/cmv'
import operacao from '../modules/operacao'
import historico from '../modules/historico'
import sanitaria from '../modules/sanitaria'
import painel from '../modules/painel'
import estoque from '../modules/estoque'
import compras from '../modules/compras'
import conta from './Seguranca'

// Para adicionar uma área nova: crie src/modules/<area>/index.tsx exportando um AppModule e inclua aqui.
export const modules: AppModule[] = [diagnostico, financeiro, contas, conciliacao, equipe, cmv, operacao, historico, sanitaria, painel, estoque, compras, conta].sort((a, b) => a.order - b.order)
