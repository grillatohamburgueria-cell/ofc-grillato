// Implementação do contrato ConciliacaoApi (ver src/domain/contratos.ts).
// Responsável: agente de conciliação.
import type { ConciliacaoApi } from '../../domain/contratos'

const todo = (n: string) => () => { throw new Error(`conciliacao.${n} ainda não implementado`) }

export const conciliacao: ConciliacaoApi = {
  resumoCanais: todo('resumoCanais') as ConciliacaoApi['resumoCanais'],
  repasses: todo('repasses') as ConciliacaoApi['repasses'],
  recebiveisPrevistos: todo('recebiveisPrevistos') as ConciliacaoApi['recebiveisPrevistos'],
}
