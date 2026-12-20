import type { AppModule } from './types'
import diagnostico from '../modules/diagnostico'
import financeiro from '../modules/financeiro'
import conciliacao from '../modules/conciliacao'

// Para adicionar uma área nova: crie src/modules/<area>/index.tsx exportando um AppModule e inclua aqui.
export const modules: AppModule[] = [diagnostico, financeiro, conciliacao].sort((a, b) => a.order - b.order)
