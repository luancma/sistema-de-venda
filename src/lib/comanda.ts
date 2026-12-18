// Cálculos das comandas: preços das linhas, promoções, desconto, total pago e em falta.
// Partilhado entre o repositório (ao registar pagamentos/fechar) e o ecrã (ao mostrar).

import { priceCart, saleDiscount, toCents, fromCents, type LinePrice, type SaleDiscount } from './pricing.ts'
import type { Comanda, PaymentMethod, Product } from '../types.ts'

export const PAYMENT_METHODS: PaymentMethod[] = ['Dinheiro', 'MB Way', 'Cartão', 'Outro']

export interface ComandaLine extends LinePrice {
  product: Product
  quantidade: number
}

export interface ComandaSummary {
  lines: ComandaLine[]
  /** subtotal depois das promoções dos produtos, antes do desconto da comanda */
  subtotal: number
  /** descontos das promoções dos produtos */
  promocaoDesconto: number
  /** desconto dado na comanda (valor/percentagem/novo total) */
  discount: SaleDiscount
  /** total final da comanda (já com o desconto da comanda) */
  total: number
  pago: number
  emFalta: number
  artigos: number
}

export function summarizeComanda(comanda: Comanda, products: Product[]): ComandaSummary {
  const byId = new Map(products.map((p) => [p.id, p]))
  const found = comanda.itens
    .map((item) => ({ item, product: byId.get(item.produto_id) }))
    .filter((x): x is { item: Comanda['itens'][number]; product: Product } => Boolean(x.product))
  const prices = priceCart(found.map(({ item, product }) => ({ ...product, quantidade: item.quantidade })))
  const lines: ComandaLine[] = found.map(({ item, product }, i) => ({
    product,
    quantidade: item.quantidade,
    ...prices[i],
  }))
  const subtotal = fromCents(lines.reduce((s, l) => s + toCents(l.total), 0))
  const promocaoDesconto = fromCents(lines.reduce((s, l) => s + toCents(l.desconto), 0))
  const discount = saleDiscount(subtotal, comanda.desconto_mode, comanda.desconto_valor)
  const total = discount.total
  const pago = fromCents(comanda.pagamentos.reduce((s, p) => s + toCents(p.valor), 0))
  const emFalta = fromCents(Math.max(0, toCents(total) - toCents(pago)))
  const artigos = lines.reduce((s, l) => s + l.quantidade, 0)
  return { lines, subtotal, promocaoDesconto, discount, total, pago, emFalta, artigos }
}
