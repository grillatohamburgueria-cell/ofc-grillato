# GRILLATO OS — arquitetura e regras de trabalho

ERP gerencial da Grillato Hamburgueria. Pergunta central: **quanto a Grillato pode gastar hoje sem comprometer os pagamentos futuros?**

## Stack

- **Front-end:** Vite + React 18 + TypeScript, `HashRouter` (rotas `#/...`), publicado no GitHub Pages em `/ofc-grillato/` pelo workflow `.github/workflows/deploy.yml` a cada push na `main`.
- **Dados:** Supabase existente (`xyyhydygqxvzqwoyllaj`). Login com as contas já existentes. Tabelas com RLS: só usuário logado lê. Usuários com `app_metadata.role = 'operador'` são bloqueados nas tabelas financeiras.
- **Tipos do banco:** `src/lib/database.types.ts` (gerado). Use `Tables<'pedidos'>` e `Views<'vw_fluxo_caixa'>` de `src/lib/supabase.ts`.
- **Gráficos:** `recharts` ou o componente `Bars` (barras HTML simples).
- **Testes:** `vitest` (`npm test`). Toda regra de cálculo fica em função pura com teste.

## Estrutura

```
src/
  app/            casca: rotas, menu, login (diretor geral)
  ui/             componentes e estilo compartilhados (diretor geral)
  lib/            supabase, formatação, datas, modo demo, useAsync (diretor geral)
  domain/         contratos entre áreas (diretor geral)
  modules/
    financeiro/   agente financeiro
    conciliacao/  agente de vendas e conciliação
    diagnostico/  agente de diagnóstico
```

Cada área só edita a própria pasta em `src/modules/<area>/`. Mudanças em `app/`, `ui/`, `lib/` ou `domain/` passam pelo diretor geral. Se precisar de um componente novo, crie dentro da sua pasta.

Cada área exporta em `index.tsx` um `AppModule` com suas telas (`routes`). O menu é montado sozinho a partir disso.

## Regras de negócio inegociáveis

1. **Não inventar valores.** Dado ausente é `null` e aparece como "—" com explicação (`<Empty>`), nunca como zero.
2. **Faturamento ≠ dinheiro disponível.** Venda só vira caixa quando o repasse/recebimento cai na conta.
3. **Compra ≠ CMV.** Compra entra no estoque; CMV é reconhecido pelo consumo das fichas técnicas dos itens vendidos.
4. **Toda conclusão mostra a fonte** (`<Source>`: tabelas/visões usadas) e **o que falta** (lacunas).
5. **Somente leitura no banco nesta etapa.** Nada de INSERT/UPDATE/DELETE/DDL pelo app ou por scripts sem aprovação do diretor geral.
6. **Repositório público:** nunca commitar dados reais da Grillato, senhas, tokens ou chaves secretas. Dados de exemplo ficam em `src/modules/<area>/demo.ts` e só aparecem no modo demonstração (`?demo`), sempre marcados.

## Modo demonstração

`https://grillatohamburgueria-cell.github.io/ofc-grillato/?demo` abre o sistema sem login, com dados de exemplo. Cada `api.ts` deve checar `isDemo()` (de `src/lib/demo.ts`) e devolver os dados de `demo.ts`. Os dados de exemplo precisam ser coerentes entre áreas: use um mesmo cenário (ver `src/domain/cenario-demo.ts`).

## Banco: o que já existe (resumo)

- Vendas: `pedidos` (canal `ifood`/`anotaai`, subtotal, taxa_entrega, taxa_plataforma, desconto, total, status), `itens_pedido`, `anotaai_eventos`, `bi_vendas_diarias`, `order_costs`, `v_cmv_pedido`.
- Financeiro: `contas_bancarias` (vazia), `lancamentos` (vazia), `contas_a_pagar`, `contas_a_receber` (vazia), `categorias_financeiras` (tipo: receita, custo_fixo, custo_variavel, operacional, imposto), `bi_caixa`, `plano_custos_fixos`, `plano_premissas` (taxas iFood/direto, metas), visões `vw_fluxo_caixa`, `v_caixa_livre`, `v_dre_periodo`, `vw_resumo_financeiro`, `v_contas_a_pagar_atual`.
- Estoque/CMV: `insumos`, `movimentacoes_estoque`, `fichas_tecnicas`, `recipe_versions`, `nf_entrada`, `notas_fiscais`, `historico_precos`, `v_cmv_produto`, `v_margem_produto`.
- Funções RPC `app_*` (dashboard, faturamento, consumo...).

Antes de usar uma tabela ou visão, confira as colunas em `database.types.ts`.

## Segurança do site (navegador)

- **Configuração:** `src/lib/seguranca.config.ts` (CAPTCHA, minutos de inatividade). Nada ali é segredo.
- **Login:** mensagens genéricas (não revelam se o e-mail existe) e freio progressivo de tentativas (`src/lib/tentativas.ts`, guarda só um hash do e-mail). É uma camada a mais: o limite de verdade é o do Supabase (Authentication → Rate Limits) e o CAPTCHA.
- **CAPTCHA:** desligado até preencher `CAPTCHA.siteKey`. Ligue junto no Supabase (Authentication → Attack Protection, com a *secret key*) e no arquivo (com a *site key*), senão o login para de funcionar.
- **Duas etapas (TOTP):** tela *Conta → Segurança da conta*. Quem ativou só vê dados depois do código (`aal2`). Para o banco também exigir isso, as regras RLS precisam checar `auth.jwt()->>'aal'`.
- **Sessão:** sai sozinho após 30 min sem uso (aviso 1 min antes, vale para todas as abas); ao sair, apaga os dados do app no navegador (ficam só as preferências listadas em `src/lib/sessao.ts`). "Sair de todos os dispositivos" na mesma tela.
- **CSP:** montada em `src/lib/csp.ts` e inserida no `index.html` só no build (`vite.config.ts`). Domínio novo (API, iframe, script) precisa ser liberado ali, senão o navegador bloqueia.
- **Outros:** o site não abre dentro de iframe de outro site, não envia *referrer*, pede para não ser indexado, e as fontes são servidas pelo próprio site (sem Google Fonts).

## Chat de suporte (IA)

- **Tela:** botão "Suporte" em todas as páginas (`src/app/suporte/`, incluído no `Shell.tsx`). No `?demo` mostra uma conversa de exemplo, sem chamar a IA.
- **Servidor:** edge function `suporte-chat`. O navegador só fala com o Supabase; as chaves ficam nos Secrets do Supabase. A IA só lê dados por ferramentas fixas (`supabase/functions/suporte-chat/regras.ts`); operador só recebe vendas, CMV e estoque. Cota: 20 perguntas/hora e 80/dia por usuário, até 6 chamadas à IA por pergunta.
- **Provedores de IA** (`supabase/functions/suporte-chat/provedores/`), escolhidos por `SUPORTE_PROVEDOR` (`gemini` | `anthropic`):
  - **Gemini (padrão, gratuito):** usa a mesma `GEMINI_API_KEY` da leitura de boletos. Modelo em `SUPORTE_MODELO_GEMINI` (padrão `gemini-flash-latest`; se não existir ou a cota dele acabar, tenta `gemini-2.5-flash` e `gemini-flash-lite-latest`). Conversões puras em `gemini_formato.ts` (testadas).
  - **Anthropic (opcional, pago):** `ANTHROPIC_API_KEY`, modelo em `SUPORTE_MODELO` (padrão `claude-sonnet-5-5`).
  - Sem `SUPORTE_PROVEDOR`: Gemini se houver `GEMINI_API_KEY`, senão Anthropic se houver `ANTHROPIC_API_KEY`, senão o chat responde "Chat ainda não configurado". O modelo usado fica gravado em `suporte_mensagens.modelo` (ex.: `gemini:gemini-flash-latest`).
  - Limite gratuito do Google esgotado: o chat avisa "O suporte gratuito atingiu o limite de hoje. Tente mais tarde." Os limites por minuto/dia aparecem no Google AI Studio (mudam com o tempo).
- **Privacidade (importante):** na camada **gratuita** do Gemini, o Google pode usar as perguntas, as respostas e os dados que as ferramentas enviam (vendas, saldos, contas a pagar, nomes de fornecedores) para melhorar os produtos dele, inclusive com leitura por pessoas. Não cole dados pessoais sensíveis no chat (CPF, senhas, dados de clientes ou funcionários). Ativar o faturamento no Google AI Studio (camada paga) ou usar a Anthropic evita esse uso.
- **Histórico:** `suporte_conversas` / `suporte_mensagens` (cada usuário lê só as suas; só a função grava).

## Alertas no celular e cópia de segurança

- **App instalável (PWA):** `public/manifest.webmanifest`, ícones em `public/icons/` (gerados por `scripts/gerar-icones.mjs`) e `public/sw.js`. O service worker **só** mostra notificações e abre o app ao tocar: não guarda páginas nem dados em cache.
- **Alertas (Web Push, sem serviço pago):** tela *Sistema → Alertas no celular* (`src/modules/sistema/`). Aparelhos em `push_inscricoes` (cada pessoa só vê os seus; inscrição por `fn_push_inscrever`). A edge function `alertas` (verify_jwt desligado; token da rotina em `configuracoes.alertas_cron_token` ou login) calcula os avisos só lendo o banco (`supabase/functions/alertas/regras.ts`, testado) e envia com VAPID (`_shared/webpush.ts`, Web Crypto, testado). Não repete o mesmo item no mesmo dia (`alertas_enviados`). Operador recebe só temperatura e limpeza.
- **Chaves VAPID:** sem nada configurado, a função `alertas` gera o par na primeira chamada e grava em `seguranca.vapid_chaves` (`fn_vapid_salvar`, só se vazia; só service_role): ninguém vê a privada. Contato padrão `mailto:contato@grillato.invalid` (troque pelo Secret `VAPID_SUBJECT`). Os Secrets `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` têm prioridade, se existirem; `scripts/gerar-chaves-vapid.mjs` é opcional.
- **iPhone:** só recebe com o site instalado na Tela de Início (iOS 16.4+).
- **Cópia de segurança:** edge function `backup-semanal` (domingo 04:20) grava JSON gzip no bucket privado `backups` (só service_role), mantém 8 semanais + 2 manuais. Tela *Sistema → Cópias de segurança* (gestores) baixa por link assinado de 5 min. Fica no mesmo projeto: baixar uma por mês e guardar fora.
