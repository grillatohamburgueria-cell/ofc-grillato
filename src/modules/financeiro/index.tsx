import type { AppModule } from '../../app/types'
import { PageHead, Empty } from '../../ui/components'

const Placeholder = ({ t }: { t: string }) => (
  <>
    <PageHead title={t} sub="Em construção." />
    <Empty>Esta tela está sendo construída.</Empty>
  </>
)

const mod: AppModule = {
  id: 'financeiro',
  section: 'Financeiro',
  order: 1,
  routes: [{ path: "financeiro/fluxo", label: "Fluxo de caixa", element: <Placeholder t="Fluxo de caixa" /> }],
}
export default mod
