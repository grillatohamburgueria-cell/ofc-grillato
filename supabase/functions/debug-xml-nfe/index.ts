// debug-xml-nfe: ferramenta de diagnóstico DESATIVADA.
// A versão anterior, sem login, baixava o XML completo de qualquer NF-e recebida usando o
// token da Focus NFe da empresa (vazamento de dados fiscais de fornecedores).
// Para diagnosticar uma nota, use consultar-nfe-chave (exige login de gestor).
Deno.serve(() =>
  new Response(JSON.stringify({ error: "Função desativada." }), {
    status: 410,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  })
);
