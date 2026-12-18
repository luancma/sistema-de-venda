import { useMemo } from 'react'
import { useQuery } from '../db/useDb.ts'
import { listComandasAbertas } from '../db/repo.ts'

/** Nº de artigos nas comandas abertas, mostrado no separador "Vender". */
export default function CartBadge() {
  const comandas = useQuery(listComandasAbertas)
  const count = useMemo(
    () => comandas.reduce((s, c) => s + c.itens.reduce((n, i) => n + i.quantidade, 0), 0),
    [comandas],
  )
  return count > 0 ? <span className="tab-count">{count}</span> : null
}
