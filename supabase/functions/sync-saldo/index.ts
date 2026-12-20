// sync-saldo: DESATIVADA. Substituída pela função `pluggy` (action "sync"), que exige login
// de gestor ou o token da rotina diária. A versão antiga não pedia login: qualquer pessoa
// podia disparar chamadas à Pluggy e acrescentar conexões (item_ids) à configuração.
Deno.serve(() =>
  new Response(JSON.stringify({ error: "Função desativada. Use a sincronização do Open Finance no GRILLATO OS." }), {
    status: 410,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  })
);
