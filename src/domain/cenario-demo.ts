// Cenário único de DADOS DE EXEMPLO usado no modo demonstração por todas as áreas.
// Não são números da Grillato. Servem para mostrar as telas funcionando.
// Hoje no cenário: data real do navegador. Valores pensados para mostrar um buraco de caixa.
export const CENARIO = {
  contas: [
    { id: 'demo-c1', nome: 'Banco principal', saldo: 150 },
    { id: 'demo-c2', nome: 'Caixa da loja', saldo: 0 },
  ],
  // Últimos 30 dias
  faturamentoBruto30d: 21400,
  pedidos30d: 300,
  mixCanais: { ifood: 0.55, anotaai: 0.40, whatsapp: 0.05 },
  taxaIfood: 0.27, // comissão + online + promoções
  taxaDireto: 0.025,
  cmvPct: 0.38,
  custosFixosMes: 6200,
  parcelasDividasMes: 1800,
  retiradasMes: 1500,
  repasseIfoodAtrasado: 900,
  deficitEsperado: 1600,
}
