// consultar-nfce-qrcode: bipagem de NFC-e (cupom de mercado) via QR Code → nf_entrada/nf_entrada_item.
// Segurança: exige login autorizado (operador pode: rotina de compras); 120 consultas/hora;
// só busca páginas de SEFAZ (*.gov.br) — antes aceitava qualquer URL (servidor virava proxy
// para a internet/rede interna, SSRF).
import { consumirLimite, erroInterno, exigirUsuario, falha, lerJson, preflight, resposta, servico } from "../_shared/seguranca.ts";

function numBR(v: string | null | undefined): number | null {
  if (v == null) return null;
  const n = parseFloat(v.replace(/\./g, "").replace(",", "."));
  return isNaN(n) ? null : n;
}
function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?\s*>/gi, "\n").replace(/<\/(p|div|tr|li|td)>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}
// Leitores configurados como teclado US em sistema ABNT2 trocam símbolos; desfaz isso.
function corrigirLayoutTeclado(s: string): string {
  return s.replace(/Ç/g, "\u0001").replace(/;/g, "\u0002").replace(/:/g, "?").replace(/}/g, "|")
    .replace(/\u0001/g, ":").replace(/\u0002/g, "/");
}
function hostSefaz(u: string): boolean {
  try {
    const url = new URL(u);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.port && /(^|\.)gov\.br$/i.test(url.hostname) && !url.username;
  } catch { return false; }
}

Deno.serve(async (req: Request) => {
  const pre = preflight(req);
  if (pre) return pre;
  try {
    const s = await exigirUsuario(req);
    if (s instanceof Response) return s;
    if (!(await consumirLimite(`nfce_qr:${s.user.id}`, 120, 3600))) return resposta(req, falha("Muitas consultas seguidas. Aguarde."), 429);
    const sb = servico();

    const body = await lerJson(req, 4000);
    if (body instanceof Response) return body;
    let conteudo = String(body.conteudo || body.url || "").trim().slice(0, 1500);
    if (!conteudo) return resposta(req, falha("Campo 'conteudo' obrigatório (texto lido do QR Code)."), 400);

    let corrigido = false;
    if (!/^https?:\/\//i.test(conteudo)) {
      const tentativa = corrigirLayoutTeclado(conteudo);
      if (/^https?:\/\//i.test(tentativa)) { conteudo = tentativa; corrigido = true; }
    }
    const chaveMatch = conteudo.replace(/[^0-9]/g, " ").match(/\b\d{44}\b/);
    const chave = chaveMatch ? chaveMatch[0] : null;

    let fetchUrl = conteudo;
    if (!/^https?:\/\//i.test(fetchUrl)) {
      if (/[.]gov\.br\b/i.test(fetchUrl) || /^www\./i.test(fetchUrl)) fetchUrl = "https://" + fetchUrl.replace(/^\/+/, "");
      else return resposta(req, { ...falha("O conteúdo lido não parece a URL do QR Code de uma NFC-e (precisa da URL completa, com o hash)."), conteudo_bipado: conteudo }, 422);
    }
    if (!hostSefaz(fetchUrl)) return resposta(req, falha("Só são aceitos QR Codes de NFC-e de sites da SEFAZ (.gov.br)."), 422);
    if (!chave) {
      return resposta(req, { ...falha("URL reconhecida, mas sem chave de acesso de 44 dígitos. Bipe de novo com boa luz/foco."), url_interpretada: fetchUrl, corrigido_layout_teclado: corrigido }, 422);
    }

    const dupA = await sb.from("nf_entrada").select("id,status").eq("chave_acesso", chave).maybeSingle();
    if (dupA.data) return resposta(req, { status: "duplicada", chave, nf_entrada_id: dupA.data.id, status_atual: dupA.data.status });

    let resp: Response;
    try {
      resp = await fetch(fetchUrl, {
        redirect: "follow",
        signal: AbortSignal.timeout(20_000),
        headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36", "Accept": "text/html,application/xhtml+xml" },
      });
    } catch (e) {
      console.error("fetch sefaz:", String(e));
      return resposta(req, falha("Não foi possível acessar a página da SEFAZ agora."), 502);
    }
    if (!hostSefaz(resp.url)) return resposta(req, falha("A SEFAZ redirecionou para um endereço não permitido."), 502);
    const html = (await resp.text()).slice(0, 2_000_000);
    const texto = stripHtml(html);

    const cnpjM = texto.match(/CNPJ:?\s*([\d]{2}\.?[\d]{3}\.?[\d]{3}\/?[\d]{4}-?[\d]{2})/i);
    const cnpj = cnpjM ? cnpjM[1].replace(/\D/g, "") : null;
    let nomeEmit: string | null = null;
    if (cnpjM) {
      const before = texto.slice(0, cnpjM.index).split("\n").map((l) => l.trim()).filter(Boolean);
      nomeEmit = before.length ? before[before.length - 1].slice(0, 200) : null;
    }

    const itemRe = /([^\n(]{2,80}?)\s*\(C[oó]digo:\s*([\w.-]+)\)[\s\S]{0,200}?Qtde\.?:\s*([\d.,]+)[\s\S]{0,80}?Unidade\s*Vl\.?:\s*([\d.,]+)[\s\S]{0,60}?\n\s*([\d.,]+)/gi;
    const itens: { codigo: string; descricao: string; quantidade: number | null; valor_unitario: number | null; valor_total: number | null }[] = [];
    let m: RegExpExecArray | null;
    while ((m = itemRe.exec(texto)) !== null && itens.length < 300) {
      itens.push({ descricao: m[1].trim(), codigo: m[2].trim(), quantidade: numBR(m[3]), valor_unitario: numBR(m[4]), valor_total: numBR(m[5]) });
    }
    if (!itens.length) {
      return resposta(req, { ...falha("Não consegui extrair itens da página da SEFAZ (layout diferente, captcha ou chave incompleta)."), http_status: resp.status, trecho_pagina: texto.slice(0, 3000) }, 422);
    }
    const valorTotal = itens.reduce((acc, it) => acc + (it.valor_total ?? 0), 0);

    let fornId: string | null = null;
    if (cnpj) {
      const { data: f } = await sb.from("fornecedores").select("id").eq("cnpj", cnpj).maybeSingle();
      if (f) fornId = f.id;
      else { const { data: nf } = await sb.from("fornecedores").insert({ nome: nomeEmit || ("Fornecedor " + cnpj), cnpj, ativo: true }).select("id").single(); fornId = nf?.id ?? null; }
    }

    const { data: ent, error: eEnt } = await sb.from("nf_entrada").insert({
      chave_acesso: chave, chave_gerada: false, fornecedor_id: fornId, valor_total: valorTotal,
      origem: "nfce_qrcode", xml_raw: null, confianca_extracao: 0.8,
    }).select("id").single();
    if (eEnt) throw eEnt;

    let pendentes = 0;
    for (let i = 0; i < itens.length; i++) {
      const it = itens[i];
      const { data: dp } = await sb.rpc("match_depara_nf", { p_forn: fornId, p_ean: null, p_desc: it.descricao });
      const match = Array.isArray(dp) ? dp[0] : dp;
      const fator = match?.fator_conversao_nf ?? 1;
      if (!match?.id) pendentes++;
      await sb.from("nf_entrada_item").insert({
        nf_entrada_id: ent.id, num_item: i + 1, ean: null,
        descricao_xml: it.descricao + " (cod. mercado " + it.codigo + ")", unidade_xml: null,
        quantidade: it.quantidade, valor_unitario: it.valor_unitario, valor_total: it.valor_total,
        insumo_id: match?.insumo_id ?? null, depara_id: match?.id ?? null, fator,
        qtd_convertida: it.quantidade != null ? it.quantidade * fator : null,
        status_match: match?.id ? "auto" : "pendente",
      });
    }
    let notaId = null;
    if (pendentes === 0) { const { data } = await sb.rpc("commit_nf_entrada", { p_id: ent.id }); notaId = data; }

    return resposta(req, {
      status: pendentes === 0 ? "commitada" : "aguardando_depara",
      chave, nf_entrada_id: ent.id, nota_fiscal_id: notaId,
      fornecedor: nomeEmit, fornecedor_cnpj: cnpj,
      valor_total: valorTotal, itens_importados: itens.length, itens_pendentes: pendentes,
      corrigido_layout_teclado: corrigido, itens,
    });
  } catch (e) {
    return erroInterno(req, e, "Não foi possível importar o cupom.");
  }
});
