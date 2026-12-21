// backup-semanal: cópia de segurança das tabelas do negócio em JSON compactado (gzip),
// guardada no bucket PRIVADO `backups` do Supabase Storage. Mantém as 8 mais novas.
//
// Publicar com verify_jwt DESLIGADO (a rotina do pg_cron chama sem login do Supabase):
//   supabase functions deploy backup-semanal --no-verify-jwt
// A função faz a própria checagem: token da rotina OU gestor logado.
//
// POST (rotina, header x-cron-token = configuracoes[backup_cron_token]): { acao: "rotina" }
// POST (gestor logado):
//   { acao: "listar" }               → cópias com data e tamanho
//   { acao: "baixar", nome }         → link assinado de 5 minutos para baixar
//   { acao: "agora" }                → faz uma cópia agora (até 2 por dia)
//
// O que fica de fora: eventos brutos de integração, chat de suporte, aparelhos de alerta,
// colunas "payload" e configurações com senha/token (ver fn_backup_tabelas / fn_backup_tabela).
import { auditar, consumirLimite, erroInterno, exigirUsuario, falha, lerJson, preflight, resposta, servico } from "../_shared/seguranca.ts";
import { HEADER_ROTINA, rotinaAutorizada } from "../_shared/rotina.ts";
import { dataDoNome, escreverCopia, nomeArquivo, nomeValido, paraApagar } from "./regras.ts";

const json = (req: Request, corpo: unknown, status = 200) => resposta(req, corpo, status, HEADER_ROTINA);
const sb = servico();
const BUCKET = "backups";
const TAMANHO_PAGINA = 2000;

async function fazerCopia(manual: boolean) {
  const inicio = Date.now();
  const { data: lista, error } = await sb.rpc("fn_backup_tabelas");
  if (error) throw new Error(`fn_backup_tabelas: ${error.message}`);
  const tabelas = ((lista ?? []) as unknown[]).map((t) => (typeof t === "string" ? t : String((t as Record<string, unknown>).fn_backup_tabelas)));

  const gz = new CompressionStream("gzip");
  const writer = gz.writable.getWriter();
  const compactado = new Response(gz.readable).arrayBuffer(); // lê enquanto escreve
  const enc = new TextEncoder();
  let bytesJson = 0;
  const contagem = await escreverCopia(
    async (texto) => { const b = enc.encode(texto); bytesJson += b.length; await writer.write(b); },
    tabelas,
    async (tabela, offset) => {
      const r = await sb.rpc("fn_backup_tabela", { p_tabela: tabela, p_offset: offset, p_limite: TAMANHO_PAGINA });
      if (r.error) throw new Error(`fn_backup_tabela(${tabela}): ${r.error.message}`);
      return (r.data ?? []) as unknown[];
    },
    new Date().toISOString(),
    TAMANHO_PAGINA,
  );
  await writer.close();
  const arquivo = new Uint8Array(await compactado);

  const nome = nomeArquivo(new Date(), manual);
  const up = await sb.storage.from(BUCKET).upload(nome, arquivo, { contentType: "application/gzip", upsert: true });
  if (up.error) throw new Error(`upload: ${up.error.message}`);

  // Retenção: só as 8 mais novas.
  const { data: objs, error: el } = await sb.storage.from(BUCKET).list("", { limit: 200 });
  if (el) throw new Error(`listar: ${el.message}`);
  const apagar = paraApagar((objs ?? []).map((o) => o.name));
  if (apagar.length) {
    const rm = await sb.storage.from(BUCKET).remove(apagar);
    if (rm.error) console.error("retenção:", rm.error.message);
  }
  const linhas = Object.values(contagem).reduce((s, n) => s + n, 0);
  return { nome, tabelas: tabelas.length, linhas, bytes_json: bytesJson, bytes: arquivo.length, apagadas: apagar.length, segundos: Math.round((Date.now() - inicio) / 1000) };
}

async function listar() {
  const { data, error } = await sb.storage.from(BUCKET).list("", { limit: 200, sortBy: { column: "name", order: "desc" } });
  if (error) throw new Error(`listar: ${error.message}`);
  return (data ?? []).filter((o) => nomeValido(o.name)).map((o) => ({
    nome: o.name,
    data: dataDoNome(o.name),
    manual: o.name.includes("-manual"),
    bytes: Number((o.metadata as Record<string, unknown> | null)?.size ?? 0) || null,
    criado_em: o.created_at ?? null,
  }));
}

Deno.serve(async (req) => {
  const pre = preflight(req, HEADER_ROTINA);
  if (pre) return pre;
  try {
    const corpo = await lerJson(req, 2_000);
    if (corpo instanceof Response) return corpo;

    const rotina = await rotinaAutorizada(req, "backup_cron_token");
    if (rotina === false) return json(req, falha("Não autorizado."), 401);
    if (rotina === true) {
      const r = await fazerCopia(false);
      console.log("backup:", JSON.stringify(r));
      await auditar("BACKUP_SEMANAL", { alvo: BUCKET, alvoId: r.nome, detalhe: { linhas: r.linhas, bytes: r.bytes } });
      return json(req, { ok: true, ...r });
    }

    // Só gestor (autorizado e não operador).
    const s = await exigirUsuario(req, { bloquearOperador: true });
    if (s instanceof Response) return s;

    if (corpo.acao === "listar") return json(req, { copias: await listar() });

    if (corpo.acao === "baixar") {
      if (!nomeValido(corpo.nome)) return json(req, falha("Cópia não encontrada."), 400);
      if (!(await consumirLimite(`backup_baixar:${s.user.id}`, 20, 3600))) return json(req, falha("Muitos downloads seguidos. Aguarde."), 429);
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(corpo.nome, 300, { download: corpo.nome });
      if (error || !data?.signedUrl) return json(req, falha("Cópia não encontrada."), 404);
      await auditar("BACKUP_DOWNLOAD", { ator: s.user.id, ip: s.ip, alvo: BUCKET, alvoId: corpo.nome });
      return json(req, { url: data.signedUrl, expira_em_seg: 300 });
    }

    if (corpo.acao === "agora") {
      if (!(await consumirLimite(`backup_agora:${s.user.id}`, 2, 86400))) return json(req, falha("Já foram feitas 2 cópias manuais hoje. Tente amanhã."), 429);
      const r = await fazerCopia(true);
      await auditar("BACKUP_MANUAL", { ator: s.user.id, ip: s.ip, alvo: BUCKET, alvoId: r.nome, detalhe: { linhas: r.linhas, bytes: r.bytes } });
      return json(req, { ok: true, ...r });
    }

    return json(req, falha("Ação desconhecida."), 400);
  } catch (e) {
    return erroInterno(req, e, "Não foi possível concluir a cópia de segurança. Tente de novo mais tarde.");
  }
});
