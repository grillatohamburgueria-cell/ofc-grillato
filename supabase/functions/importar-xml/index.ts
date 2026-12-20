// importar-xml: importa NF-e de entrada a partir do XML.
// Segurança: exige login autorizado (operador pode: é rotina de compras/estoque);
// XML de no máximo 2 MB; 120 importações/hora por usuário; erros internos não vazam.
import { consumirLimite, erroInterno, exigirUsuario, falha, lerJson, preflight, resposta, servico } from "../_shared/seguranca.ts";

function tag(xml: string, name: string): string | null {
  const m = xml.match(new RegExp(`<(?:\\w+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:\\w+:)?${name}>`, "i"));
  return m ? m[1].trim() : null;
}
function num(v: string | null): number | null { if (v == null) return null; const n = parseFloat(v.replace(",", ".")); return isNaN(n) ? null : n; }

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  try {
    const s = await exigirUsuario(req);
    if (s instanceof Response) return s;
    if (!(await consumirLimite(`importar_xml:${s.user.id}`, 120, 3600))) return resposta(req, falha("Muitas importações seguidas. Aguarde."), 429);
    const sb = servico();

    const body = await lerJson(req, 2_000_000);
    if (body instanceof Response) return body;
    const xml = String(body.xml || "");
    if (!xml || xml.length < 100) return resposta(req, falha("Campo 'xml' obrigatório (conteúdo do XML da NF-e)."), 400);
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return resposta(req, falha("XML com DOCTYPE/ENTITY não é aceito."), 400);

    let chave = "";
    const idm = xml.match(/Id="NFe(\d{44})"/i) || xml.match(/<chNFe>(\d{44})<\/chNFe>/i);
    if (idm) chave = idm[1];
    if (!chave) return resposta(req, falha("Não encontrei a chave de acesso (44 dígitos) no XML. Confirme que é um XML de NF-e."), 422);

    const emitBlock = (xml.match(/<(?:\w+:)?emit>[\s\S]*?<\/(?:\w+:)?emit>/i) || [""])[0];
    const cnpj = (tag(emitBlock, "CNPJ") || "").replace(/\D/g, "");
    const nomeEmit = (tag(emitBlock, "xFant") || tag(emitBlock, "xNome") || ("Fornecedor " + (cnpj || "?"))).slice(0, 200);
    const ideBlock = (xml.match(/<(?:\w+:)?ide>[\s\S]*?<\/(?:\w+:)?ide>/i) || [""])[0];
    const numero = tag(ideBlock, "nNF") || "";
    const dh = tag(ideBlock, "dhEmi") || tag(ideBlock, "dEmi") || "";
    const dataEmissao = dh ? dh.slice(0, 10) : null;
    const totalBlock = (xml.match(/<(?:\w+:)?ICMSTot>[\s\S]*?<\/(?:\w+:)?ICMSTot>/i) || [""])[0];
    const valorTotal = num(tag(totalBlock, "vNF"));

    const dets = xml.match(/<(?:\w+:)?det\b[\s\S]*?<\/(?:\w+:)?det>/gi) || [];
    const itens = dets.slice(0, 990).map((d, i) => {
      const prod = (d.match(/<(?:\w+:)?prod>[\s\S]*?<\/(?:\w+:)?prod>/i) || [""])[0] || d;
      const nItemM = d.match(/nItem="(\d+)"/i);
      const ean = (tag(prod, "cEAN") || "").replace(/[^0-9]/g, "");
      return {
        num_item: nItemM ? parseInt(nItemM[1]) : (i + 1),
        ean: (ean && ean.length >= 8) ? ean : null,
        codigo: tag(prod, "cProd"),
        descricao: (tag(prod, "xProd") || "").slice(0, 300),
        ncm: tag(prod, "NCM"),
        unidade: tag(prod, "uCom"),
        quantidade: num(tag(prod, "qCom")),
        valor_unitario: num(tag(prod, "vUnCom")),
        valor_total: num(tag(prod, "vProd")),
      };
    }).filter((it) => it.descricao);
    if (!itens.length) return resposta(req, falha("Nenhum item (det/prod) encontrado no XML."), 422);

    const dupA = await sb.from("nf_entrada").select("id").eq("chave_acesso", chave).maybeSingle();
    const dupB = await sb.from("notas_fiscais").select("id").eq("chave_acesso", chave).maybeSingle();
    if (dupA.data || dupB.data) return resposta(req, { status: "duplicada", chave });

    let fornId: string | null = null;
    if (cnpj) {
      const { data: f } = await sb.from("fornecedores").select("id").eq("cnpj", cnpj).maybeSingle();
      if (f) fornId = f.id;
      else { const { data: nf } = await sb.from("fornecedores").insert({ nome: nomeEmit, cnpj, ativo: true }).select("id").single(); fornId = nf?.id ?? null; }
    }

    const { data: ent, error: eEnt } = await sb.from("nf_entrada").insert({
      chave_acesso: chave, chave_gerada: false, fornecedor_id: fornId,
      numero_nf: String(numero || ""), data_emissao: dataEmissao, valor_total: valorTotal,
      origem: "xml", xml_raw: xml, confianca_extracao: 1,
    }).select("id").single();
    if (eEnt) throw eEnt;

    let pendentes = 0;
    for (const it of itens) {
      const { data: dp } = await sb.rpc("match_depara_nf", { p_forn: fornId, p_ean: it.ean, p_desc: it.descricao });
      const m = Array.isArray(dp) ? dp[0] : dp;
      const fator = m?.fator_conversao_nf ?? 1;
      const qtd = it.quantidade;
      if (!m?.id) pendentes++;
      await sb.from("nf_entrada_item").insert({
        nf_entrada_id: ent.id, num_item: it.num_item, ean: it.ean,
        descricao_xml: it.descricao, ncm: it.ncm, unidade_xml: it.unidade,
        quantidade: qtd, valor_unitario: it.valor_unitario, valor_total: it.valor_total,
        insumo_id: m?.insumo_id ?? null, depara_id: m?.id ?? null, fator,
        qtd_convertida: qtd != null ? qtd * fator : null,
        status_match: m?.id ? "auto" : "pendente",
      });
    }

    let notaId = null;
    if (pendentes === 0) { const { data } = await sb.rpc("commit_nf_entrada", { p_id: ent.id }); notaId = data; }

    return resposta(req, {
      status: pendentes === 0 ? "commitada" : "aguardando_depara",
      chave, nf_entrada_id: ent.id, nota_fiscal_id: notaId,
      fornecedor: nomeEmit, fornecedor_cnpj: cnpj || null,
      numero, data_emissao: dataEmissao, valor_total: valorTotal,
      itens_importados: itens.length, itens_pendentes: pendentes,
    });
  } catch (e) {
    return erroInterno(req, e, "Não foi possível importar o XML.");
  }
});
