import type { AppModule } from '../../app/types'
import { PageHead, Empty } from '../../ui/components'

const Placeholder = ({ t }: { t: string }) => (
  <>
    <PageHead title={t} sub="Em construção." />
    <Empty>Esta tela está sendo construída.</Empty>
  </>
)

const mod: AppModule = {
  id: 'conciliacao',
  section: 'Vendas',
  order: 2,
  routes: [{ path: "vendas/canais", label: "Vendas por canal", element: <Placeholder t="Vendas por canal" /> }],
}
export default mod
