import type { ReactNode } from 'react'

/** Cada área (módulo) exporta uma lista de telas. O menu e as rotas são montados a partir dela. */
export type ModuleRoute = {
  /** Caminho sem barra inicial, ex.: "financeiro/contas". Use "" para a tela inicial. */
  path: string
  /** Texto no menu. */
  label: string
  element: ReactNode
  /** Esconde do menu (rotas de detalhe). */
  hidden?: boolean
}
export type AppModule = { id: string; section: string; order: number; routes: ModuleRoute[] }
