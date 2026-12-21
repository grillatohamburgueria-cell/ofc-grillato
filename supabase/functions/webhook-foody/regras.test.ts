import { describe, expect, it } from 'vitest'
import {
  casarEntregador, chaveEvento, dataIso, extrairEvento, limparTexto, mascararPayload, normNome, numero, separarEventos, statusDoTipo, tokensRecebidos,
} from './regras'

// Aviso no formato do webhook de logística do Open Delivery (DeliveryOrderEvent, v1.7.1). Dados inventados.
const OPEN_DELIVERY = {
  deliveryId: '48ae4d68-6626-11ed-9022-0242ac120002',
  orderId: '52122852-6626-11ed-9022-0242ac120002',
  orderDisplayId: '1234',
  merchant: { id: '00000000000000-loja-exemplo', name: 'Loja Exemplo' },
  event: { type: 'ORDER_DELIVERED', datetime: '2026-12-20T22:15:00Z', message: 'Entregue para Fulano (11) 98765-4321' },
  customerName: 'Fulano de Tal',
  vehicle: { type: 'MOTORBIKE_BAG', container: 'THERMIC' },
  deliveryPrice: { price: { value: 7.5, currency: 'BRL' }, pricingList: 'NORMAL', additionalPricePercentual: 0 },
  orderDeliveryFee: { value: 6, currency: 'BRL' },
  deliveryPerson: { id: 'mb-77', name: 'José Exemplo', phone: '11999990000', pictureURL: 'https://exemplo/foto.jpg' },
  geoLocalization: { latitude: -23.5, longitude: -46.6, lastAddress: { district: 'Centro', distanceToPickup: '0', distanceToDelivery: '0', timestamp: '2026-12-20T22:15:00Z' } },
  deliveryAddress: { street: 'Rua Exemplo', number: '10', district: 'Vila Exemplo', city: 'Cidade Exemplo', postalCode: '00000-000', latitude: -23.4, longitude: -46.5 },
  distance: 3200,
}

describe('normNome', () => {
  it('ignora acento, maiúsculas e espaços', () => {
    expect(normNome('  JOSÉ   Exemplo ')).toBe('jose exemplo')
    expect(normNome(null)).toBe('')
  })
})

describe('statusDoTipo', () => {
  it('entende os eventos do Open Delivery', () => {
    expect(statusDoTipo('PENDING')).toBe('pendente')
    expect(statusDoTipo('ACCEPTED')).toBe('aceito')
    expect(statusDoTipo('PICKUP_ONGOING')).toBe('aceito')
    expect(statusDoTipo('ARRIVED_AT_MERCHANT')).toBe('aceito')
    expect(statusDoTipo('ORDER_PICKED')).toBe('coletado')
    expect(statusDoTipo('DELIVERY_ONGOING')).toBe('coletado')
    expect(statusDoTipo('ARRIVED_AT_CUSTOMER')).toBe('coletado')
    expect(statusDoTipo('ORDER_DELIVERED')).toBe('entregue')
    expect(statusDoTipo('DELIVERY_FINISHED')).toBe('entregue')
    expect(statusDoTipo('RETURNING_TO_MERCHANT')).toBe('entregue')
    expect(statusDoTipo('CANCELLED')).toBe('cancelado')
    expect(statusDoTipo('REJECTED')).toBe('cancelado')
    expect(statusDoTipo('DISPATCHED')).toBe('coletado')
    expect(statusDoTipo('CONCLUDED')).toBe('entregue')
    expect(statusDoTipo('READY_FOR_PICKUP')).toBe('pendente')
  })
  it('entende variações em português', () => {
    expect(statusDoTipo('Saiu para entrega')).toBe('coletado')
    expect(statusDoTipo('entregue')).toBe('entregue')
    expect(statusDoTipo('Pedido cancelado')).toBe('cancelado')
    expect(statusDoTipo('aceito')).toBe('aceito')
  })
  it('pedido de cancelamento não é cancelamento', () => {
    expect(statusDoTipo('CANCELLATION_REQUESTED')).toBe('outro')
    expect(statusDoTipo('CANCELLATION_REQUEST_DENIED')).toBe('outro')
  })
  it('desconhecido vira outro', () => {
    expect(statusDoTipo(null)).toBe('outro')
    expect(statusDoTipo('xyz')).toBe('outro')
  })
})

describe('numero e dataIso', () => {
  it('lê número, texto e objeto Price', () => {
    expect(numero(6.5)).toBe(6.5)
    expect(numero('R$ 6,50')).toBe(6.5)
    expect(numero('1.234,56')).toBe(1234.56)
    expect(numero({ value: 7, currency: 'BRL' })).toBe(7)
    expect(numero('abc')).toBeNull()
  })
  it('aceita ISO e epoch, recusa lixo', () => {
    expect(dataIso('2026-12-20T22:15:00Z')).toBe('2026-12-20T22:15:00.000Z')
    expect(dataIso(1766268900)).toBe(new Date(1766268900 * 1000).toISOString())
    expect(dataIso('1766268900000')).toBe(new Date(1766268900000).toISOString())
    expect(dataIso('ontem')).toBeNull()
    expect(dataIso('1990-01-01')).toBeNull()
  })
})

describe('extrairEvento', () => {
  it('lê o formato Open Delivery', () => {
    const e = extrairEvento(OPEN_DELIVERY)
    expect(e).toMatchObject({
      tipo: 'ORDER_DELIVERED', status: 'entregue', pedidoExterno: OPEN_DELIVERY.orderId, pedidoDisplay: '1234', entregaId: OPEN_DELIVERY.deliveryId,
      entregadorId: 'mb-77', entregadorNome: 'José Exemplo', eventoEm: '2026-12-20T22:15:00.000Z', distanciaKm: 3.2, taxaEntrega: 6, valorLogistica: 7.5,
      bairro: 'Vila Exemplo', cidade: 'Cidade Exemplo',
    })
    expect(e.refsCandidatas).toEqual([OPEN_DELIVERY.orderId])
  })
  it('lê formatos parecidos em português e o tipo pela URL', () => {
    const e = extrairEvento({ pedido: { id: '65a1b2c3d4e5f60718293a4b', numero: 87, entregador: 'Maria Teste', distancia: '2,4', taxa_entrega: '5,00', status: 'Entregue' } }, 'x')
    expect(e).toMatchObject({ status: 'entregue', pedidoExterno: '65a1b2c3d4e5f60718293a4b', pedidoDisplay: '87', entregadorNome: 'Maria Teste', distanciaKm: 2.4, taxaEntrega: 5 })
    expect(extrairEvento({ orderId: 'a' }, 'ORDER_PICKED').status).toBe('coletado')
  })
  it('junta ids externos para casar com o Anota Aí', () => {
    const e = extrairEvento({ orderId: 'foody-1', externalId: '65a1b2c3d4e5f60718293a4b', event: { type: 'ACCEPTED' } })
    expect(e.refsCandidatas).toEqual(['foody-1', '65a1b2c3d4e5f60718293a4b'])
  })
  it('distância em metros e valores absurdos', () => {
    expect(extrairEvento({ distanceInMeters: 1500 }).distanciaKm).toBe(1.5)
    expect(extrairEvento({ distance: 4.26 }).distanciaKm).toBe(4.3)
    expect(extrairEvento({ distance: 999999 }).distanciaKm).toBeNull()
    expect(extrairEvento({ deliveryFee: -3 }).taxaEntrega).toBeNull()
  })
  it('corpo vazio ou estranho não quebra', () => {
    expect(extrairEvento(null).status).toBe('outro')
    expect(extrairEvento('texto').pedidoExterno).toBeNull()
  })
})

describe('separarEventos', () => {
  it('aceita lista, { events } e objeto único', () => {
    expect(separarEventos([{ a: 1 }, { a: 2 }])).toHaveLength(2)
    expect(separarEventos({ events: [{ a: 1 }] })).toEqual([{ a: 1 }])
    expect(separarEventos({ a: 1 })).toEqual([{ a: 1 }])
    expect(separarEventos(Array.from({ length: 80 }, () => ({})))).toHaveLength(50)
    expect(separarEventos(5)).toEqual([])
  })
})

describe('mascararPayload', () => {
  const m = mascararPayload(OPEN_DELIVERY) as Record<string, any>
  const texto = JSON.stringify(m)
  it('remove dados do cliente', () => {
    expect(m.customerName).toBe('[removido]')
    expect(m.deliveryAddress.street).toBe('[removido]')
    expect(m.deliveryAddress.number).toBe('[removido]')
    expect(m.deliveryAddress.postalCode).toBe('[removido]')
    expect(m.deliveryAddress.latitude).toBe('[removido]')
    expect(m.geoLocalization).toBe('[removido]')
    expect(texto).not.toContain('Fulano')
    expect(texto).not.toContain('98765')
    expect(texto).not.toContain('Rua Exemplo')
  })
  it('mantém bairro, cidade, valores, entregador e loja', () => {
    expect(m.deliveryAddress.district).toBe('Vila Exemplo')
    expect(m.deliveryAddress.city).toBe('Cidade Exemplo')
    expect(m.deliveryPrice.price.value).toBe(7.5)
    expect(m.deliveryPerson.name).toBe('José Exemplo')
    expect(m.deliveryPerson.phone).toBe('[removido]')
    expect(m.deliveryPerson.pictureURL).toBe('[removido]')
    expect(m.merchant.name).toBe('Loja Exemplo')
    expect(m.event.type).toBe('ORDER_DELIVERED')
  })
  it('nome fora de entregador/loja sai; objeto cliente sai inteiro', () => {
    const x = mascararPayload({ customer: { name: 'A', phone: '1' }, pessoa: { nome: 'B' }, items: [{ name: 'X-Burger' }] }) as Record<string, any>
    expect(x.customer).toBe('[removido]')
    expect(x.pessoa.nome).toBe('[removido]')
    expect(x.items).toBe('[removido]')
  })
  it('limita profundidade', () => {
    let fundo: any = { v: 1 }
    for (let i = 0; i < 15; i++) fundo = { f: fundo }
    expect(JSON.stringify(mascararPayload(fundo))).toContain('[…]')
  })
})

describe('limparTexto', () => {
  it('apaga e-mail, CPF, CNPJ e telefone', () => {
    expect(limparTexto('a@b.com 123.456.789-00 12.345.678/0001-90 (11) 98765-4321 +55 11 3333-4444')).toBe('[email] [doc] [doc] [telefone] [telefone]')
    expect(limparTexto('Pedido 1234 entregue às 22:15 em 2026-12-20')).toBe('Pedido 1234 entregue às 22:15 em 2026-12-20')
  })
})

describe('casarEntregador', () => {
  const colabs = [
    { id: 'c1', nome: 'José Exemplo' },
    { id: 'c2', nome: 'Maria Teste da Silva' },
    { id: 'c3', nome: 'Ana Um' },
    { id: 'c4', nome: 'Ana Dois' },
  ]
  it('usa o vínculo do gestor primeiro (id e depois nome)', () => {
    expect(casarEntregador('Zé', 'mb-77', [{ nomeFoody: 'Outro', entregadorIdFoody: 'mb-77', colaboradorId: 'c3' }], colabs)).toEqual({ colaboradorId: 'c3', como: 'vinculo' })
    expect(casarEntregador('ZÉ ', null, [{ nomeFoody: 'Zé', colaboradorId: 'c1' }], colabs)).toEqual({ colaboradorId: 'c1', como: 'vinculo' })
  })
  it('nome igual sem acento', () => {
    expect(casarEntregador('jose exemplo', null, [], colabs)).toEqual({ colaboradorId: 'c1', como: 'nome' })
  })
  it('nome parcial só com um candidato', () => {
    expect(casarEntregador('Maria Teste', null, [], colabs)).toEqual({ colaboradorId: 'c2', como: 'nome_parcial' })
    expect(casarEntregador('Ana', null, [], colabs)).toBeNull()
    expect(casarEntregador('Jo', null, [], colabs)).toBeNull()
    expect(casarEntregador('Pedro', null, [], colabs)).toBeNull()
    expect(casarEntregador(null, null, [], colabs)).toBeNull()
  })
  it('nome repetido não casa', () => {
    expect(casarEntregador('Ana Um', null, [], [...colabs, { id: 'c5', nome: 'ana um' }])).toBeNull()
  })
})

describe('chaveEvento', () => {
  it('pedido + tipo + hora; sem isso, o hash do corpo', () => {
    expect(chaveEvento(extrairEvento(OPEN_DELIVERY), 'h')).toBe(`${OPEN_DELIVERY.orderId}|ORDER_DELIVERED|2026-12-20T22:15:00.000Z`)
    expect(chaveEvento(extrairEvento({ orderId: 'x' }), 'abc')).toBe('corpo:abc')
  })
})

describe('tokensRecebidos', () => {
  it('procura em cabeçalhos e na URL', () => {
    const h = new Headers({ authorization: 'Bearer abc', 'x-webhook-token': 'def' })
    expect(tokensRecebidos(h, new URL('https://x/f?token=ghi'))).toEqual(['abc', 'def', 'ghi'])
    expect(tokensRecebidos(new Headers(), new URL('https://x/f'))).toEqual([])
  })
})
