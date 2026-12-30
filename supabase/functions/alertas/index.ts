// alertas: calcula os alertas do dia (só LÊ o banco) e envia Web Push para os aparelhos inscritos.
//
// Publicar com verify_jwt DESLIGADO (a rotina do pg_cron chama sem login do Supabase):
//   supabase functions deploy alertas --no-verify-jwt
// A função faz a própria checagem: token da rotina OU usuário logado e autorizado.
//
// POST (rotina, header x-cron-token = configuracoes[alertas_cron_token]):
//   { rodada: "geral" | "temperatura" }
// POST (usuário logado):
//   { acao: "chave" }                         → chave pública VAPID (para inscrever o aparelho)
//   { teste: true, inscricao_id? }            → notificação de teste nos aparelhos da própria pessoa
//   { acao: "previa" }  (só gestor)           → o que seria avisado agora (sem enviar)
//
// Chaves VAPID: Secrets VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT; se não existirem,
// seguranca.vapid_chaves (fn_vapid_chaves); se também não houver, gera o par na primeira chamada e
// grava por fn_vapid_salvar (só service_role). A privada nunca sai do servidor.
import { auditar, consumirLimite, erroInterno, exigirUsuario, falha, lerJson, preflight, resposta, servico } from "../_shared/seguranca.ts";
import { HEADER_ROTINA, rotinaAutorizada } from "../_shared/rotina.ts";
import { type ChavesVapid, enviarPush } from "../_shared/webpush.ts";
import { resolverChaves } from "../_shared/vapid.ts";
import {
  agoraEmSaoPaulo, type Agora, calcularAlertas, type Conta, type Dados, diaOperacao, type Documento, type Equipamento, type Leitura,
  mesAnterior, montarNotificacao, paraAparelho, type Prefs, type Rodada, somarDias, type TarefaLimpeza,
} from "./regras.ts";

const json = (req: Request, corpo: unknown, status = 200) => resposta(req, corpo, status, HEADER_ROTINA);
const sb = servico();
const MAX_NOTIFICACOES_POR_APARELHO = 4;

// ───────────── Chaves ─────────────

async function chavesVapid(): Promise<ChavesVapid | null> {
  const linha = (data: unknown) => ((Array.isArray(data) ? data[0] : data) as ChavesVapid | undefined) ?? null;
  const r = await resolverChaves({
    env: { publica: Deno.env.get("VAPID_PUBLIC_KEY"), privada: Deno.env.get("VAPID_PRIVATE_KEY"), assunto: Deno.env.get("VAPID_SUBJECT") },
    lerBanco: async () => {
      const { data, error } = await sb.rpc("fn_vapid_chaves");
      if (error) throw new Error(`fn_vapid_chaves: ${error.message}`);
      return linha(data);
    },
    salvarBanco: async (c) => {
      const { data, error } = await sb.rpc("fn_vapid_salvar", { p_publica: c.publica, p_privada: c.privada, p_assunto: c.assunto });
      if (error) throw new Error(`fn_vapid_salvar: ${error.message}`);
      return linha(data);
    },
    log: (m) => console.log(m),
  });
  if (r?.origem === "gerada") await auditar("VAPID_GERADA", { alvo: "seguranca.vapid_chaves" });
  return r?.chaves ?? null;
}

// ───────────── Leitura dos dados (somente leitura) ─────────────

function deve<T>(r: { data: T | null; error: { message: string } | null }, onde: string): T {
  if (r.error) throw new Error(`${onde}: ${r.error.message}`);
  return (r.data ?? []) as T;
}

async function carregar(agora: Agora, rodada: Rodada): Promise<Dados> {
  const dia = diaOperacao(agora);
  const hoje = agora.dia;
  const [equip, leit] = await Promise.all([
    sb.from("equipamentos_frio").select("id, nome, ativo").eq("ativo", true),
    sb.from("leituras_temperatura").select("id, equipamento_id, data, turno, valor, fora_faixa, registrado_em").gte("data", somarDias(dia, -1)),
  ]);
  const base: Dados = {
    agora, contas: [], saldoEmpresa: null, limpeza: [], documentos: [], ultimaContagem: null, estoqueBaixo: [],
    equipamentos: deve(equip, "equipamentos_frio") as Equipamento[],
    leituras: (deve(leit, "leituras_temperatura") as Leitura[]).map((l) => ({ ...l, valor: Number(l.valor) })),
  };
  if (rodada === "temperatura") return base;

  const inicioHoje = `${hoje}T00:00:00-03:00`;
  const [pend, novos, bancos, tarefas, regs, docs, inv, ifood, insumosRaw] = await Promise.all([
    sb.from("contas_a_pagar").select("id, descricao, valor, data_vencimento, status, origem, created_at").in("status", ["aberto", "atrasado"]).lte("data_vencimento", somarDias(hoje, 7)),
    sb.from("contas_a_pagar").select("id, descricao, valor, data_vencimento, status, origem, created_at").eq("origem", "email_dda").gte("created_at", inicioHoje),
    sb.from("contas_bancarias").select("saldo_atual, tipo, pessoal").eq("ativo", true),
    sb.from("limpeza_tarefas").select("id, nome, frequencia, ativo").eq("ativo", true),
    sb.from("limpeza_registros").select("tarefa_id, data").gte("data", somarDias(dia, -70)),
    sb.from("documentos_validade").select("id, nome, pessoa, validade, aviso_dias, ativo").eq("ativo", true),
    sb.from("inventario_sessoes").select("confirmada_em").eq("status", "confirmada").not("confirmada_em", "is", null).order("confirmada_em", { ascending: false }).limit(1),
    // Relatório mensal do iFood (migration 20261226000000). Só importa do dia 1 ao 7; se a tabela não existir, ignora.
    Number(hoje.slice(8, 10)) <= 7
      ? sb.from("ifood_relatorio_importacoes").select("competencia").gte("competencia", mesAnterior(hoje))
      : Promise.resolve({ data: null, error: null }),
    sb.from("insumos").select("id, nome, estoque_atual, estoque_minimo, unidade_compra").eq("ativo", true).gt("estoque_minimo", 0),
  ]);

  type InsumoRow = { id: string; nome: string; estoque_atual: number | null; estoque_minimo: number | null; unidade_compra: string | null };
  const estoqueBaixo = (deve(insumosRaw, "insumos") as InsumoRow[])
    .filter((i) => i.estoque_atual != null && i.estoque_minimo != null && Number(i.estoque_atual) <= Number(i.estoque_minimo))
    .map((i) => ({ id: i.id, nome: i.nome, estoque: Number(i.estoque_atual), minimo: Number(i.estoque_minimo), unidade: i.unidade_compra ?? "un" }));

  type ContaRow = Omit<Conta, "criado_dia"> & { created_at: string | null };
  const porId = new Map<string, Conta>();
  for (const c of [...deve(pend, "contas_a_pagar"), ...deve(novos, "contas_a_pagar")] as ContaRow[]) {
    porId.set(c.id, {
      id: c.id, descricao: c.descricao, valor: Number(c.valor), data_vencimento: c.data_vencimento, status: c.status, origem: c.origem,
      criado_dia: c.created_at ? agoraEmSaoPaulo(new Date(c.created_at)).dia : null,
    });
  }

  // Saldo de partida: contas da empresa com saldo informado (sem pessoal e sem cartão) + dinheiro em caixa.
  const contasEmpresa = (deve(bancos, "contas_bancarias") as { saldo_atual: number | null; tipo: string | null; pessoal: boolean }[])
    .filter((b) => !b.pessoal && b.tipo !== "cartao_credito" && b.saldo_atual != null);
  const caixaDin = await sb.from("v_caixa_dinheiro").select("saldo").maybeSingle();
  const dinheiroCaixa = !caixaDin.error && caixaDin.data?.saldo != null ? Number(caixaDin.data.saldo) : null;
  const saldoEmpresa = (contasEmpresa.length || dinheiroCaixa != null)
    ? contasEmpresa.reduce((s, b) => s + Number(b.saldo_atual), 0) + (dinheiroCaixa ?? 0)
    : null;

  const ultimaPorTarefa = new Map<string, string>();
  for (const r of deve(regs, "limpeza_registros") as { tarefa_id: string; data: string }[]) {
    if ((ultimaPorTarefa.get(r.tarefa_id) ?? "") < r.data) ultimaPorTarefa.set(r.tarefa_id, r.data);
  }
  const limpeza = (deve(tarefas, "limpeza_tarefas") as Omit<TarefaLimpeza, "ultima">[]).map((t) => ({ ...t, ultima: ultimaPorTarefa.get(t.id) ?? null }));

  const ultimaInv = (deve(inv, "inventario_sessoes") as { confirmada_em: string }[])[0]?.confirmada_em ?? null;

  return {
    ...base,
    contas: [...porId.values()],
    saldoEmpresa,
    limpeza,
    documentos: deve(docs, "documentos_validade") as Documento[],
    ultimaContagem: ultimaInv ? agoraEmSaoPaulo(new Date(ultimaInv)).dia : null,
    estoqueBaixo,
    // Erro (ex.: tabela ainda não criada) = não sabe = não avisa. Fora do dia 1 a 7 também não avisa.
    ifoodImportados: ifood.error || !ifood.data ? null : (ifood.data as { competencia: string }[]).map((r) => String(r.competencia).slice(0, 10)),
  };
}

// ───────────── Envio ─────────────

type Inscricao = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string; prefs: Prefs | null; falhas: number };

async function papeis(ids: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  for (const id of new Set(ids)) {
    const { data, error } = await sb.rpc("fn_papel_usuario", { p_user: id });
    if (error) throw new Error(`papel: ${error.message}`);
    out.set(id, typeof data === "string" && data ? data : null);
  }
  return out;
}

async function registrarResultado(insc: Inscricao, ok: boolean, expirada: boolean, erro?: string) {
  if (expirada || (!ok && insc.falhas + 1 >= 10)) {
    await sb.from("push_inscricoes").delete().eq("id", insc.id);
    return;
  }
  if (ok) await sb.from("push_inscricoes").update({ last_ok: new Date().toISOString(), falhas: 0, ultimo_erro: null }).eq("id", insc.id);
  else await sb.from("push_inscricoes").update({ falhas: insc.falhas + 1, ultimo_erro: (erro ?? "falha").slice(0, 200) }).eq("id", insc.id);
}

async function executar(rodada: Rodada) {
  const chaves = await chavesVapid();
  if (!chaves) throw new Error("Chaves VAPID ausentes ou inválidas.");
  const agora = agoraEmSaoPaulo();
  const dados = await carregar(agora, rodada);
  const alertas = calcularAlertas(dados, rodada);

  const insc = deve(await sb.from("push_inscricoes").select("id, user_id, endpoint, p256dh, auth, prefs, falhas"), "push_inscricoes") as Inscricao[];
  const resumo = { rodada, grupos: alertas.map((a) => a.grupo), aparelhos: insc.length, enviadas: 0, falhas: 0, removidos: 0 };
  if (!insc.length || !alertas.length) return resumo;

  const papelDe = await papeis(insc.map((i) => i.user_id));
  const ja = deve(await sb.from("alertas_enviados").select("inscricao_id, chave").eq("dia", agora.dia), "alertas_enviados") as { inscricao_id: string; chave: string }[];
  const jaPor = new Map<string, Set<string>>();
  for (const j of ja) (jaPor.get(j.inscricao_id) ?? jaPor.set(j.inscricao_id, new Set()).get(j.inscricao_id)!).add(j.chave);

  for (const i of insc) {
    const papel = papelDe.get(i.user_id) ?? null;
    if (!papel) { await sb.from("push_inscricoes").delete().eq("id", i.id); resumo.removidos++; continue; } // perdeu o acesso
    const lista = paraAparelho(alertas, papel, i.prefs, jaPor.get(i.id) ?? new Set()).slice(0, MAX_NOTIFICACOES_POR_APARELHO);
    for (const a of lista) {
      // Reserva as chaves antes de enviar: se duas rodadas coincidirem, só uma envia.
      const { data: reservadas, error } = await sb.from("alertas_enviados")
        .upsert(a.itens.map((it) => ({ inscricao_id: i.id, dia: agora.dia, chave: it.chave })), { onConflict: "inscricao_id,dia,chave", ignoreDuplicates: true })
        .select("chave");
      if (error) throw new Error(`alertas_enviados: ${error.message}`);
      const novas = new Set((reservadas ?? []).map((r: { chave: string }) => r.chave));
      const itens = a.itens.filter((it) => novas.has(it.chave));
      if (!itens.length) continue;
      const n = montarNotificacao({ ...a, itens });
      const r = await enviarPush(chaves, i, { titulo: n.titulo, corpo: n.corpo, url: n.url, tag: n.tag }, { urgente: n.urgente });
      await registrarResultado(i, r.ok, r.expirada, r.erro);
      if (r.ok) { resumo.enviadas++; continue; }
      resumo.falhas++;
      // Não foi: libera as chaves para tentar na próxima rodada (se o aparelho ainda existir).
      if (!r.expirada) await sb.from("alertas_enviados").delete().eq("inscricao_id", i.id).eq("dia", agora.dia).in("chave", itens.map((it) => it.chave));
      else { resumo.removidos++; break; }
    }
  }
  // Limpeza: guarda só 30 dias de histórico de envios.
  await sb.from("alertas_enviados").delete().lt("dia", somarDias(agora.dia, -30));
  return resumo;
}

// ───────────── Entrada ─────────────

Deno.serve(async (req) => {
  const pre = preflight(req, HEADER_ROTINA);
  if (pre) return pre;
  try {
    const corpo = await lerJson(req, 4_000);
    if (corpo instanceof Response) return corpo;

    const rotina = await rotinaAutorizada(req, "alertas_cron_token");
    if (rotina === false) return json(req, falha("Não autorizado."), 401);
    if (rotina === true) {
      const rodada: Rodada = corpo.rodada === "temperatura" ? "temperatura" : "geral";
      const r = await executar(rodada);
      console.log("alertas:", JSON.stringify(r));
      return json(req, { ok: true, ...r });
    }

    const s = await exigirUsuario(req);
    if (s instanceof Response) return s;

    if (corpo.acao === "chave") {
      const c = await chavesVapid();
      if (!c) return json(req, falha("Alertas indisponíveis no servidor agora. Avise o administrador."), 503);
      return json(req, { publica: c.publica });
    }

    if (corpo.teste === true || corpo.acao === "teste") {
      if (!(await consumirLimite(`alertas_teste:${s.user.id}`, 6, 3600))) return json(req, falha("Muitos testes seguidos. Aguarde um pouco."), 429);
      const c = await chavesVapid();
      if (!c) return json(req, falha("Alertas indisponíveis no servidor agora. Avise o administrador."), 503);
      let q = sb.from("push_inscricoes").select("id, user_id, endpoint, p256dh, auth, prefs, falhas").eq("user_id", s.user.id);
      if (typeof corpo.inscricao_id === "string" && /^[0-9a-f-]{36}$/i.test(corpo.inscricao_id)) q = q.eq("id", corpo.inscricao_id);
      const insc = deve(await q, "push_inscricoes") as Inscricao[];
      if (!insc.length) return json(req, falha("Nenhum aparelho ativado. Toque em “Ativar alertas neste aparelho” primeiro."), 404);
      let ok = 0;
      const erros: string[] = [];
      for (const i of insc) {
        const r = await enviarPush(c, i, { titulo: "Teste do GRILLATO OS", corpo: "Se você está lendo isto, os alertas funcionam neste aparelho.", url: "#/sistema/alertas", tag: "teste" }, { urgente: true, ttlSeg: 600 });
        await registrarResultado(i, r.ok, r.expirada, r.erro);
        if (r.ok) ok++;
        else erros.push(r.expirada ? "um aparelho tinha desativado os alertas e foi removido" : (r.erro ?? "falha"));
      }
      return json(req, { ok: ok > 0, enviados: ok, total: insc.length, erros });
    }

    if (corpo.acao === "previa") {
      if (s.papel === "operador") return json(req, falha("Sem permissão para esta área."), 403);
      const agora = agoraEmSaoPaulo();
      const alertas = calcularAlertas(await carregar(agora, "geral"), "geral");
      await auditar("ALERTAS_PREVIA", { ator: s.user.id, ip: s.ip });
      return json(req, { agora, alertas: alertas.map((a) => ({ grupo: a.grupo, ...montarNotificacao(a) })) });
    }

    return json(req, falha("Ação desconhecida."), 400);
  } catch (e) {
    return erroInterno(req, e);
  }
});
