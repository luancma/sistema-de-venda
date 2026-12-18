import { beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, replaceDatabase, exportDatabase } from '../src/db/database.ts'
import {
  saveProduct, listProducts, deleteProduct, createComanda, listComandas, listComandasAbertas, getComanda,
  addComandaItem, setComandaItemQty, removeComandaItem, updateComanda, setComandaDesconto, addComandaPagamento,
  fecharComanda, cancelComanda, listTransactions, listComandasPendentes, addNucleo, renameNucleo, wipeData,
} from '../src/db/repo.ts'
import { summarizeComanda } from '../src/lib/comanda.ts'

const today = () => new Date().toLocaleDateString('sv-SE')
const json = (obj: unknown) => new TextEncoder().encode(JSON.stringify(obj))

beforeEach(async () => {
  await openDatabase()
  await replaceDatabase(json({ products: [], transactions: [], comandas: [], nucleos: [] }))
})

describe('comandas', () => {
  it('cria várias comandas por pessoa, com núcleo opcional e número sequencial', async () => {
    const a = await createComanda({ pessoa: ' Ana ', nucleo: 'Porto', responsavel: 'Rui', atividade: 'Feira' })
    const b = await createComanda({ pessoa: 'João' })
    const cs = listComandas()
    expect(cs.map((c) => [c.numero, c.pessoa, c.nucleo, c.status])).toEqual([[1, 'Ana', 'Porto', 'aberta'], [2, 'João', '', 'aberta']])
    expect(listComandasAbertas().map((c) => c.id)).toEqual([a, b])
    expect(getComanda(a)).toMatchObject({ atividade: 'Feira', responsavel: 'Rui' })
    await expect(createComanda({ pessoa: '   ' })).rejects.toThrow('pessoa')
    await updateComanda(a, { pessoa: 'Ana Maria', nucleo: '', observacao: 'Nota' })
    expect(getComanda(a)).toMatchObject({ pessoa: 'Ana Maria', nucleo: '', observacao: 'Nota' })
  })

  it('desconta stock ao adicionar, ajusta na quantidade e repõe ao remover', async () => {
    const p = await saveProduct({ nome: 'Camiseta', qtd: 5, valor: 10, caixa_destino: 'C1' })
    const id = await createComanda({ pessoa: 'Ana' })
    await addComandaItem(id, p, 2)
    expect(listProducts()[0].qtd).toBe(3)
    await addComandaItem(id, p, 1)
    expect(getComanda(id)!.itens).toHaveLength(1)
    expect(getComanda(id)!.itens[0].quantidade).toBe(3)
    expect(listProducts()[0].qtd).toBe(2)
    await setComandaItemQty(id, p, 4)
    expect(listProducts()[0].qtd).toBe(1)
    await setComandaItemQty(id, p, 1)
    expect(listProducts()[0].qtd).toBe(4)
    await removeComandaItem(id, p)
    expect(getComanda(id)!.itens).toEqual([])
    expect(listProducts()[0].qtd).toBe(5)
  })

  it('vender acima do stock exige observação; produto sem limite não mexe no stock', async () => {
    const p = await saveProduct({ nome: 'A', qtd: 2, valor: 5, caixa_destino: 'C1' })
    const r = await saveProduct({ nome: 'Rifa', qtd: 0, valor: 2, sem_limite: true, caixa_destino: 'C1' })
    const id = await createComanda({ pessoa: 'Ana' })
    await expect(addComandaItem(id, p, 3)).rejects.toThrow(/Stock insuficiente/)
    expect(getComanda(id)!.itens).toEqual([])
    expect(listProducts().find((x) => x.id === p)!.qtd).toBe(2)
    await updateComanda(id, { observacao: 'stock para contar' })
    await addComandaItem(id, p, 3)
    expect(listProducts().find((x) => x.id === p)!.qtd).toBe(-1)
    await addComandaItem(id, r, 50)
    expect(listProducts().find((x) => x.id === r)!.qtd).toBe(0)
    expect(getComanda(id)!.itens.find((i) => i.produto_id === r)!.quantidade).toBe(50)
  })

  it('promoções contam a comanda inteira e o desconto fica guardado', async () => {
    const a = await saveProduct({ sku: 'OLG-2XL', sku_pai: 'OLG', nome: 'Camiseta Olga', tamanho: '2XL', qtd: 5, valor: 15, promocao: 'LEVE_2_PAGUE_1' })
    const b = await saveProduct({ sku: 'OLG-3XL', sku_pai: 'OLG', nome: 'Camiseta Olga', tamanho: '3XL', qtd: 5, valor: 15, promocao: 'LEVE_2_PAGUE_1' })
    const id = await createComanda({ pessoa: 'Ana' })
    await addComandaItem(id, a, 1)
    await addComandaItem(id, b, 1)
    let s = summarizeComanda(getComanda(id)!, listProducts())
    expect(s.subtotal).toBe(15)
    expect(s.promocaoDesconto).toBe(15)
    expect(s.total).toBe(15)
    await setComandaDesconto(id, 'percent', '10')
    s = summarizeComanda(getComanda(id)!, listProducts())
    expect(s.discount.desconto).toBe(1.5)
    expect(s.total).toBe(13.5)
  })

  it('regista pagamentos parciais, fecha com valor pendente e recebe o resto depois', async () => {
    const p = await saveProduct({ nome: 'A', qtd: 5, valor: 10, caixa_destino: 'Caixa 1' })
    const id = await createComanda({ pessoa: 'Ana', nucleo: 'Porto', responsavel: 'Rui', atividade: 'Feira' })
    await addComandaItem(id, p, 3)
    const r1 = await addComandaPagamento(id, { valor: '10,00', metodo: 'Dinheiro', responsavel: 'Rui' })
    expect(r1).toEqual({ pago: 10, emFalta: 20 })
    await expect(addComandaPagamento(id, { valor: 25 })).rejects.toThrow(/excede/)
    await expect(addComandaPagamento(id, { valor: 0 })).rejects.toThrow(/inválido/)

    const fecho = await fecharComanda(id)
    expect(fecho).toMatchObject({ numero: 1, total: 30, pago: 10, emFalta: 20 })
    expect(getComanda(id)).toMatchObject({ status: 'fechada' })
    expect(listComandasPendentes()).toMatchObject([{ id, numero: 1, pessoa: 'Ana', total: 30, pago: 10, emFalta: 20 }])
    expect(listProducts()[0].qtd).toBe(2) // não desconta duas vezes
    const tx = listTransactions(today(), today())
    expect(tx).toHaveLength(1)
    expect(tx[0]).toMatchObject({
      venda_id: id, comanda_id: id, comanda_numero: 1, nome: 'Ana', nucleo: 'Porto', responsavel: 'Rui',
      atividade: 'Feira', preco: 30, caixa_destino: 'Caixa 1',
    })
    await expect(addComandaItem(id, p, 1)).rejects.toThrow(/fechada/)
    await expect(fecharComanda(id)).rejects.toThrow(/fechada/)

    const r2 = await addComandaPagamento(id, { valor: 20, metodo: 'MB Way' })
    expect(r2).toEqual({ pago: 30, emFalta: 0 })
    expect(listComandasPendentes()).toEqual([])
    expect(getComanda(id)).toMatchObject({ status: 'fechada' })
    await expect(addComandaPagamento(id, { valor: 0.01 })).rejects.toThrow(/não tem valor em falta/)
  })

  it('depois de fechada, apagar o produto não estraga o valor em falta nem os pagamentos posteriores', async () => {
    const p = await saveProduct({ nome: 'A', qtd: 5, valor: 10, caixa_destino: 'C1' })
    const id = await createComanda({ pessoa: 'Ana' })
    await addComandaItem(id, p, 2)
    await fecharComanda(id)
    await deleteProduct(p)
    const r = await addComandaPagamento(id, { valor: 10, metodo: 'Dinheiro' })
    expect(r).toEqual({ pago: 10, emFalta: 10 })
  })

  it('aplica o desconto da comanda ao fechar e reparte-o pelas linhas', async () => {
    const a = await saveProduct({ nome: 'A', qtd: 5, valor: 10, caixa_destino: 'C1' })
    const b = await saveProduct({ nome: 'B', qtd: 5, valor: 20, caixa_destino: 'C1' })
    const id = await createComanda({ pessoa: 'Ana' })
    await addComandaItem(id, a, 1)
    await addComandaItem(id, b, 1)
    await setComandaDesconto(id, 'valor', '5')
    const fecho = await fecharComanda(id)
    expect(fecho.total).toBe(25)
    const tx = listTransactions(today(), today())
    expect(tx.reduce((s, t) => s + t.preco, 0)).toBe(25)
    expect(tx.reduce((s, t) => s + t.desconto_venda, 0)).toBe(5)
    expect(tx.every((t) => t.desconto_info)).toBe(true)
  })

  it('cancelar comanda aberta ou fechada repõe o stock e apaga a venda', async () => {
    const p = await saveProduct({ nome: 'A', qtd: 5, valor: 10, caixa_destino: 'C1' })
    const id1 = await createComanda({ pessoa: 'Ana' })
    await addComandaItem(id1, p, 2)
    expect(listProducts()[0].qtd).toBe(3)
    await cancelComanda(id1)
    expect(listProducts()[0].qtd).toBe(5)
    expect(getComanda(id1)!.status).toBe('cancelada')
    expect(listComandasAbertas()).toEqual([])

    const id2 = await createComanda({ pessoa: 'João' })
    await addComandaItem(id2, p, 1)
    await fecharComanda(id2)
    expect(listProducts()[0].qtd).toBe(4)
    expect(listTransactions(today(), today())).toHaveLength(1)
    await cancelComanda(id2)
    expect(getComanda(id2)!.status).toBe('cancelada')
    expect(listTransactions(today(), today())).toEqual([])
    expect(listProducts()[0].qtd).toBe(5)
    await cancelComanda(id2) // não repõe stock duas vezes
    expect(listProducts()[0].qtd).toBe(5)
  })

  it('apagar um produto retira-o das comandas abertas e renomear núcleo atualiza a comanda', async () => {
    const p = await saveProduct({ nome: 'A', qtd: 5, valor: 10, caixa_destino: 'C1' })
    const id = await createComanda({ pessoa: 'Ana', nucleo: 'Prto' })
    await addNucleo('Prto')
    await addComandaItem(id, p, 1)
    await renameNucleo('Prto', 'Porto')
    expect(getComanda(id)!.nucleo).toBe('Porto')
    await deleteProduct(p)
    expect(getComanda(id)!.itens).toEqual([])
    await expect(fecharComanda(id)).rejects.toThrow(/não tem artigos/)
  })

  it('as comandas vão no backup e backups antigos sem comandas continuam válidos', async () => {
    const p = await saveProduct({ nome: 'A', qtd: 5, valor: 10, caixa_destino: 'C1' })
    const id = await createComanda({ pessoa: 'Ana' })
    await addComandaItem(id, p, 1)
    await addComandaPagamento(id, { valor: 4, metodo: 'Cartão' })
    const backup = exportDatabase()
    expect(JSON.parse(backup).comandas).toHaveLength(1)

    await wipeData('vendas')
    expect(listComandas()).toEqual([])
    await replaceDatabase(new TextEncoder().encode(backup))
    expect(listComandas()).toHaveLength(1)
    expect(getComanda(id)!.pagamentos[0]).toMatchObject({ valor: 4, metodo: 'Cartão' })

    await replaceDatabase(json({ products: [], transactions: [], nucleos: [] }))
    expect(listComandas()).toEqual([])
  })
})
