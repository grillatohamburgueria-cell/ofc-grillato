// Regras puras do webhook do Foody Delivery (sem Deno, sem rede): usadas pela edge function
// webhook-foody e testadas com vitest em regras.test.ts.
//
// Não sabemos ainda o formato exato que o Foody manda. Por isso a leitura é tolerante:
// procura os nomes de campo do padrão Open Delivery (Abrasel, v1.7.1, "DeliveryOrderEvent" do
// webhook de logística e "Event" do webhook de pedidos) e variações comuns em português.
//   https://github.com/Abrasel-Nacional/opendelivery/blob/master/openapi.yaml
// Campos do padrão usados aqui:
//   orderId, orderDisplayId, deliveryId, event.type, event.datetime, deliveryPerson.{id,name},
//   deliveryPrice.price.value, orderDeliveryFee.value, deliveryAddress.{district,city}
//   e, no webhook de pedidos, eventType / createdAt.

// deno-lint-ignore no-explicit-any
type Any = any;

export type StatusFoody = "pendente" | "aceito" | "coletado" | "entregue" | "cancelado" | "outro";

export type EventoFoody = {
  /** Tipo do evento como veio (ex.: ORDER_DELIVERED). */
  tipo: string | null;
  status: StatusFoody;
  /** Id do pedido no sistema de origem (Open Delivery: orderId). */
  pedidoExterno: string | null;
  /** Número curto mostrado ao cliente (Open Delivery: orderDisplayId). */
  pedidoDisplay: string | null;
  /** Outros ids que podem ser o id do pedido no Anota Aí (para casar com nossos pedidos). */
  refsCandidatas: string[];
  entregaId: string | null;
  entregadorId: string | null;
  entregadorNome: string | null;
  /** ISO. null = o evento não trouxe data válida (a função usa a hora de chegada). */
  eventoEm: string | null;
  distanciaKm: number | null;
  /** Taxa de entrega paga pelo cliente. */
  taxaEntrega: number | null;
  /** Valor cobrado pela logística / pago ao entregador, se vier. */
  valorLogistica: number | null;
  bairro: string | null;
  cidade: string | null;
  canal: string | null;
};

const MAX_TXT = 120;

/** Texto sem acento, minúsculo e com espaços simples. Mesma regra de public.fn_foody_norm. */
export function normNome(s: string | null | undefined): string {
  return (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

const txt = (v: unknown, max = MAX_TXT): string | null => {
  if (v == null) return null;
  if (typeof v === "number" && Number.isFinite(v)) return String(v).slice(0, max);
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
};

const obj = (v: unknown): Record<string, Any> | null => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, Any> : null);

/** Primeiro valor não vazio entre vários caminhos ("a.b.c"). */
function pegar(raiz: Any, caminhos: string[]): unknown {
  for (const c of caminhos) {
    let v: Any = raiz;
    for (const p of c.split(".")) {
      v = obj(v)?.[p];
      if (v == null) break;
    }
    if (v != null && v !== "") return v;
  }
  return null;
}

/** Número a partir de número, texto ("6,50", "R$ 7") ou objeto Price ({ value }). */
export function numero(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") {
    const t = v.replace(/[^\d,.-]/g, "");
    if (!t) return null;
    const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
    return Number.isFinite(n) ? n : null;
  }
  const o = obj(v);
  if (o) return numero(o.value ?? o.valor ?? o.amount ?? o.price ?? null);
  return null;
}

/** Data ISO válida (aceita também epoch em segundos ou milissegundos). */
export function dataIso(v: unknown): string | null {
  if (v == null || v === "") return null;
  let d: Date;
  if (typeof v === "number") d = new Date(v < 1e12 ? v * 1000 : v);
  else if (typeof v === "string") {
    if (/^\d{10,13}$/.test(v.trim())) return dataIso(Number(v.trim()));
    d = new Date(v);
  } else return null;
  const t = d.getTime();
  // Entre 2020 e 2100: fora disso é lixo ou campo errado.
  if (!Number.isFinite(t) || t < Date.UTC(2020, 0, 1) || t > Date.UTC(2100, 0, 1)) return null;
  return d.toISOString();
}

const chaveTipo = (s: string) => normNome(s).toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");

/**
 * Status do nosso lado a partir do tipo do evento.
 * Open Delivery (logística): PENDING, ACCEPTED, REJECTED, PICKUP_ONGOING, ARRIVED_AT_MERCHANT, ORDER_PICKED,
 * DELIVERY_ONGOING, ARRIVED_AT_CUSTOMER, ORDER_DELIVERED, RETURNING_TO_MERCHANT, RETURNED_TO_MERCHANT,
 * DELIVERY_FINISHED, CANCELLED. Open Delivery (pedidos): DISPATCHED, PICKED_UP, DELIVERED, CONCLUDED, CANCELLED...
 */
export function statusDoTipo(tipo: string | null | undefined): StatusFoody {
  if (!tipo) return "outro";
  const k = chaveTipo(tipo);
  if (!k) return "outro";
  // Pedido de cancelamento (ou recusa do cancelamento) ainda não é cancelamento.
  if (/CANCELLATION_REQUEST|CANCELLED_DENIED|CANCEL_DENIED/.test(k)) return "outro";
  if (/CANCEL|REJECT|RECUS|DENIED|NEGAD/.test(k)) return "cancelado";
  if (/ORDER_DELIVERED|^DELIVERED$|DELIVERY_FINISHED|CONCLU|FINISH|FINALIZ|COMPLETED|ENTREGUE|RETURN|RETORN|^DONE$/.test(k)) return "entregue";
  if (/PICKED|COLET|DELIVERY_ONGOING|DISPATCH|ARRIVED_AT_CUSTOMER|CAMINHO_DO_CLIENTE|EM_ROTA|SAIU|EM_ENTREGA|ON_THE_WAY|IN_TRANSIT|ROUTE/.test(k)) return "coletado";
  if (/ACCEPT|ACEIT|ASSIGN|ATRIBU|PICKUP_ONGOING|ARRIVED_AT_MERCHANT|A_CAMINHO|GOING_TO/.test(k)) return "aceito";
  if (/PENDING|PENDENT|CREATED|CRIAD|NEW|NOVO|CONFIRM|PREPAR|READY|PRONTO|AGUARD|WAITING/.test(k)) return "pendente";
  return "outro";
}

const CHAVES_ENTREGADOR = ["deliveryPerson", "deliveryMan", "courier", "driver", "rider", "deliverer", "entregador", "motoboy", "motorista"];

function entregador(p: Any): { id: string | null; nome: string | null } {
  const fontes = [p, obj(p.delivery), obj(p.order), obj(p.data), obj(p.pedido), obj(p.entrega)].filter(Boolean);
  for (const f of fontes) {
    for (const k of CHAVES_ENTREGADOR) {
      const v = f[k];
      if (typeof v === "string" && v.trim()) return { id: null, nome: txt(v, 80) };
      const o = obj(v);
      if (o) {
        const nome = txt(o.name ?? o.nome ?? o.fullName ?? o.displayName ?? [o.firstName, o.lastName].filter(Boolean).join(" "), 80);
        const id = txt(o.id ?? o._id ?? o.uuid ?? o.code ?? o.codigo, 80);
        if (nome || id) return { id, nome };
      }
    }
    const nomeSolto = txt(f.deliveryPersonName ?? f.courierName ?? f.driverName ?? f.nomeEntregador ?? f.entregadorNome ?? f.nome_entregador, 80);
    if (nomeSolto) return { id: txt(f.deliveryPersonId ?? f.courierId ?? f.driverId ?? f.entregadorId, 80), nome: nomeSolto };
  }
  return { id: null, nome: null };
}

/** Distância em km. Valores grandes ou campos "em metros" são convertidos. */
function distancia(p: Any, pg: (c: string[]) => unknown = (c) => pegar(p, c)): number | null {
  const metros = numero(pg( ["distanceInMeters", "distanceMeters", "distancia_metros", "delivery.distanceInMeters", "route.distanceInMeters"]));
  if (metros != null && metros >= 0) return Math.round((metros / 1000) * 10) / 10;
  const v = numero(pg([
    "distanceKm", "distance_km", "distanciaKm", "distancia_km", "distance", "distancia",
    "delivery.distance", "delivery.distanceKm", "route.distance", "order.distance", "data.distance", "deliveryAddress.distance",
  ]));
  if (v == null || v < 0) return null;
  const km = v > 200 ? v / 1000 : v; // acima de 200 "km" só pode ser metro
  return km > 200 ? null : Math.round(km * 10) / 10;
}

const CANAIS = ["ifood", "anotaai", "whatsapp", "balcao"];
export function canalDe(v: unknown): string | null {
  const t = normNome(typeof v === "string" ? v : "");
  if (!t) return null;
  if (t.includes("ifood")) return "ifood";
  if (t.includes("anota")) return "anotaai";
  if (t.includes("whats")) return "whatsapp";
  if (t.includes("balc")) return "balcao";
  return CANAIS.includes(t) ? t : "outro";
}

/** Lê os campos que interessam de um aviso do Foody (formato Open Delivery ou parecido). */
export function extrairEvento(payload: unknown, tipoDaUrl: string | null = null): EventoFoody {
  const p: Any = obj(payload) ?? {};
  const order = obj(p.order) ?? obj(p.pedido) ?? obj(p.data) ?? {};
  const ev = obj(p.event) ?? obj(p.evento);
  // Procura no corpo e, se não achar, dentro de order/pedido/data.
  const pg = (c: string[]) => pegar(p, c) ?? pegar(order, c);
  const tipo = txt(
    ev?.type ?? ev?.tipo ?? ev?.status ?? p.eventType ?? p.event_type ?? (typeof p.event === "string" ? p.event : null) ??
      p.type ?? p.tipo ?? p.status ?? p.situacao ?? order.status ?? tipoDaUrl,
    60,
  );
  const pedidoExterno = txt(pg(["orderId", "order_id", "uid", "order.id", "order._id", "order.orderId", "pedido.id", "pedidoId", "pedido_id", "data.orderId", "data.id"]), 120);
  const pedidoDisplay = txt(pg([
    "orderDisplayId", "displayId", "order.displayId", "order.orderDisplayId", "shortReference", "order.shortReference",
    "order.number", "order.code", "numeroPedido", "numero_pedido", "codigoPedido", "pedido.numero", "pedido.codigo", "data.displayId",
  ]), 40);
  const extras = [
    "externalId", "externalOrderId", "externalReference", "integrationId", "sourceOrderId", "partnerOrderId", "merchantOrderId",
    "order.externalId", "order.externalReference", "order.integrationId", "order.sourceOrderId", "order.partnerOrderId",
    "data.externalId", "pedido.idExterno", "idExterno", "id_externo",
  ].map((c) => txt(pg([c]), 120)).filter((x): x is string => !!x);
  const refsCandidatas = [...new Set([pedidoExterno, ...extras].filter((x): x is string => !!x))].slice(0, 10);
  const ent = entregador(p);
  const endereco = obj(pg(["deliveryAddress", "order.deliveryAddress", "address", "endereco", "customer.address", "order.customer.address", "destination", "dropoff"]));
  // Foody: "event" pode ser genérico (ex.: mudança de status) e o estado real vem em "status".
  let status = statusDoTipo(tipo);
  if (status === "outro") status = statusDoTipo(txt(p.status ?? order.status, 60));
  return {
    tipo,
    status,
    pedidoExterno,
    pedidoDisplay,
    refsCandidatas,
    entregaId: txt(pg(["deliveryId", "delivery_id", "delivery.id", "entregaId"]), 120),
    entregadorId: ent.id,
    entregadorNome: ent.nome,
    eventoEm: dataIso(pg(["event.datetime", "event.dateTime", "event.createdAt", "datetime", "dateTime", "timestamp", "eventDate", "updatedAt", "updateDate", "createdAt", "data_hora", "dataHora", "order.updatedAt"])),
    distanciaKm: distancia(p, pg),
    taxaEntrega: positivo(numero(pg(["orderDeliveryFee", "deliveryFee", "order.deliveryFee", "order.orderDeliveryFee", "taxaEntrega", "taxa_entrega", "order.total.deliveryFee", "data.deliveryFee"]))),
    valorLogistica: positivo(numero(pg(["deliveryPrice.price", "deliveryPrice", "courierFee", "deliveryPersonFee", "valorEntregador", "valor_entregador", "delivery.price", "freight"]))),
    bairro: txt(endereco?.district ?? endereco?.neighborhood ?? endereco?.neighbourhood ?? endereco?.bairro, 80),
    cidade: txt(endereco?.city ?? endereco?.cidade, 80),
    canal: canalDe(pg(["salesChannel", "order.salesChannel", "channel", "canal", "origin", "source", "order.source"])),
  };
}

function positivo(n: number | null): number | null {
  return n == null || n < 0 || n > 10000 ? null : Math.round(n * 100) / 100;
}

/** Alguns sistemas mandam vários eventos de uma vez (lista ou { events: [...] }). */
export function separarEventos(corpo: unknown, max = 50): unknown[] {
  if (Array.isArray(corpo)) return corpo.slice(0, max);
  const o = obj(corpo);
  if (!o) return [];
  for (const k of ["events", "eventos", "data"]) if (Array.isArray(o[k])) return (o[k] as unknown[]).slice(0, max);
  return [o];
}

// ─────────── Remoção de dados pessoais do cliente ───────────

const REMOVER = new Set([
  "customer", "cliente", "consumer", "recipient", "destinatario", "buyer", "comprador",
  "customername", "customerphone", "customerphonelocalizer", "customerdocument", "customeremail",
  "phone", "phones", "phonenumber", "telefone", "celular", "whatsapp", "mobile", "localizer",
  "document", "documento", "cpf", "cnpj", "rg", "taxpayeridentificationnumber", "email",
  "street", "streetname", "streetnumber", "rua", "logradouro", "number", "numero", "complement", "complemento",
  "reference", "referencia", "postalcode", "zipcode", "cep", "formattedaddress", "fulladdress", "enderecocompleto", "addressline",
  "latitude", "longitude", "lat", "lng", "lon", "coordinates", "coordenadas", "location", "geolocalization", "geolocation", "polyline",
  "message", "mensagem", "description", "descricao", "comment", "comments", "comentario", "motivo", "reason_text",
  "instructions", "observation", "observations", "observacao", "observacoes", "notes", "note", "obs",
  "pickupcode", "confirmationcode", "deliverycode", "codigoconfirmacao", "picture", "pictureurl", "photo", "foto",
  "externaltrackingurl", "trackingurl", "orderurl", "token", "secret", "password", "senha", "authorization",
  "items", "itens", "payments", "pagamentos", "card", "cartao",
]);

/** Pais em que "name"/"nome" é de alguém que pode aparecer (entregador, loja, veículo). Fora deles, nome sai. */
const NOME_PERMITIDO = new Set([...CHAVES_ENTREGADOR.map((k) => k.toLowerCase()), "merchant", "loja", "store", "restaurant", "vehicle", "veiculo", "event", "evento", "status"]);

const RE_EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const RE_CPF = /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g;
const RE_CNPJ = /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g;
const RE_FONE = /(\+?55\s?)?\(?\b\d{2}\)?\s?9?\d{4}[-\s]\d{4}\b/g;

/** Apaga e-mail, CPF, CNPJ e telefone que apareçam soltos num texto. */
export function limparTexto(s: string, max = 300): string {
  return s.replace(RE_EMAIL, "[email]").replace(RE_CNPJ, "[doc]").replace(RE_CPF, "[doc]").replace(RE_FONE, "[telefone]").slice(0, max);
}

/**
 * Cópia do aviso sem dados pessoais do cliente: nome, telefone, documento, e-mail, rua/número/CEP,
 * coordenadas e observações saem. Ficam bairro, cidade, distância, valores, horários, status e o
 * nome/id do entregador (sem telefone e foto).
 */
export function mascararPayload(v: unknown, pai = "", nivel = 0): unknown {
  if (nivel > 8) return "[…]";
  if (v == null || typeof v === "boolean" || typeof v === "number") return v;
  if (typeof v === "string") return limparTexto(v);
  if (Array.isArray(v)) return v.slice(0, 30).map((x) => mascararPayload(x, pai, nivel + 1));
  const o = obj(v);
  if (!o) return null;
  const out: Record<string, unknown> = {};
  let n = 0;
  for (const [k, val] of Object.entries(o)) {
    if (++n > 80) break;
    const kk = k.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (REMOVER.has(kk)) { out[k] = "[removido]"; continue; }
    if ((kk === "name" || kk === "nome" || kk === "fullname" || kk === "firstname" || kk === "lastname") && !NOME_PERMITIDO.has(pai)) {
      out[k] = "[removido]";
      continue;
    }
    out[k] = mascararPayload(val, kk, nivel + 1);
  }
  return out;
}

// ─────────── Entregador do Foody x colaborador ───────────

export type Vinculo = { nomeFoody: string; entregadorIdFoody?: string | null; colaboradorId: string };
export type Colab = { id: string; nome: string };
export type Casamento = { colaboradorId: string; como: "vinculo" | "nome" | "nome_parcial" } | null;

/**
 * Descobre o colaborador do entregador do Foody:
 *  1. vínculo cadastrado pelo gestor (pelo id do Foody ou pelo nome);
 *  2. nome igual (sem acento e sem diferença de maiúsculas);
 *  3. um nome contido no outro no começo ("João" x "João Silva"), só se houver UM candidato.
 * Sem certeza, devolve null e o gestor vincula na tela "Integração Foody".
 */
export function casarEntregador(nome: string | null, idFoody: string | null, vinculos: Vinculo[], colabs: Colab[]): Casamento {
  const n = normNome(nome);
  if (idFoody) {
    const v = vinculos.find((x) => x.entregadorIdFoody && x.entregadorIdFoody === idFoody);
    if (v) return { colaboradorId: v.colaboradorId, como: "vinculo" };
  }
  if (!n) return null;
  const v = vinculos.find((x) => normNome(x.nomeFoody) === n);
  if (v) return { colaboradorId: v.colaboradorId, como: "vinculo" };
  const iguais = colabs.filter((c) => normNome(c.nome) === n);
  if (iguais.length === 1) return { colaboradorId: iguais[0].id, como: "nome" };
  if (iguais.length > 1) return null;
  if (n.length < 3) return null;
  const parciais = colabs.filter((c) => {
    const cn = normNome(c.nome);
    return cn.length >= 3 && (cn.startsWith(n + " ") || n.startsWith(cn + " "));
  });
  return parciais.length === 1 ? { colaboradorId: parciais[0].id, como: "nome_parcial" } : null;
}

/** Chave de idempotência: mesmo pedido + mesmo tipo + mesma hora = mesmo aviso repetido. */
export function chaveEvento(e: EventoFoody, hashCorpo: string): string {
  const pedido = e.pedidoExterno ?? e.entregaId ?? (e.pedidoDisplay ? `#${e.pedidoDisplay}` : null);
  if (pedido && e.tipo && e.eventoEm) return `${pedido}|${chaveTipo(e.tipo)}|${e.eventoEm}`.slice(0, 300);
  return `corpo:${hashCorpo}`;
}

/** Procura o token em todos os lugares em que o Foody pode mandar. */
export function tokensRecebidos(headers: { get(n: string): string | null }, url: URL): string[] {
  const vals = [
    headers.get("authorization"), headers.get("x-webhook-token"), headers.get("x-foody-token"), headers.get("x-api-key"),
    headers.get("x-access-token"), headers.get("x-auth-token"), headers.get("token"), headers.get("apikey-foody"),
    url.searchParams.get("token"), url.searchParams.get("key"),
  ];
  return [...new Set(vals.map((v) => (v ?? "").replace(/^(Bearer|Token|Basic)\s+/i, "").trim()).filter((v) => v.length > 0 && v.length <= 500))];
}

/** Token enviado no corpo JSON (o Foody manda em "token"). Só texto curto, nunca objeto. */
export function tokenDoCorpo(bruto: string): string[] {
  try {
    const j = bruto ? JSON.parse(bruto) : null;
    const t = j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, unknown>).token : null;
    return typeof t === "string" && t.trim().length > 0 && t.length <= 500 ? [t.trim()] : [];
  } catch { return []; }
}
