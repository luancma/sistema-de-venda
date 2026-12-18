import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '../db/useDb.ts'
import {
  listProducts, listComandasAbertas, addComandaItem, setComandaItemQty, removeComandaItem,
  setComandaDesconto, updateComanda, fecharComanda, cancelComanda,
} from '../db/repo.ts'
import DiscountBox from '../components/DiscountBox.tsx'
import { formatEuro, promoLabel } from '../lib/pricing.ts'
import { summarizeComanda, type ComandaLine } from '../lib/comanda.ts'
import { useToast } from '../components/Toast.tsx'
import { useConfirm } from '../components/ConfirmProvider.tsx'
import { useSessao, nomeValido } from '../lib/sessionStore.ts'
import { stockIlimitado } from '../lib/stock.ts'
import { groupPieces } from '../lib/pieces.ts'
import PieceCard from '../components/PieceCard.tsx'
import ConfirmModal from '../components/ConfirmModal.tsx'
import QtyInput from '../components/QtyInput.tsx'
import CategoryFilter from '../components/CategoryFilter.tsx'
import TrashIcon from '../components/TrashIcon.tsx'
import ComandaFormModal from '../components/ComandaFormModal.tsx'
import PaymentModal from '../components/PaymentModal.tsx'
import { errorMessage } from '../lib/errors.ts'
import type { DiscountMode, PageProps, Product } from '../types.ts'

const norm = (s: string) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const comandaLabel = (n: number) => `#${String(n).padStart(2, '0')}`
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })

export default function Vender({ goTo }: PageProps) {
  const { responsavel, atividade } = useSessao()
  const toast = useToast()
  const askConfirm = useConfirm()
  const products = useQuery(listProducts)
  const comandas = useQuery(listComandasAbertas)
  const [search, setSearch] = useState('')
  const [cats, setCats] = useState<string[]>([])
  const [comandaFilter, setComandaFilter] = useState('')
  const [newOpen, setNewOpen] = useState(false)
  const [paymentOpen, setPaymentOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [obsDraft, setObsDraft] = useState('')
  // comanda ativa: guardada neste aparelho para sobreviver a refresh
  const [activeId, setActiveId] = useState(() => {
    try { return localStorage.getItem('loja.comandaAtiva') ?? '' } catch { return '' }
  })
  useEffect(() => {
    if (!comandas.some((c) => c.id === activeId)) setActiveId(comandas[0]?.id ?? '')
  }, [comandas, activeId])
  useEffect(() => {
    try {
      if (activeId) localStorage.setItem('loja.comandaAtiva', activeId)
      else localStorage.removeItem('loja.comandaAtiva')
    } catch { /* ignora */ }
  }, [activeId])

  const active = comandas.find((c) => c.id === activeId) ?? null
  useEffect(() => { setObsDraft(active?.observacao ?? '') }, [active?.id, active?.observacao])

  // ecrãs médios (861–1023px): comanda num painel lateral (drawer) que abre/fecha;
  // no computador largo fica sempre aberto e no telemóvel não tem efeito
  const [drawerOpen, setDrawerOpen] = useState(() => { try { return localStorage.getItem('loja.cartDrawer') === '1' } catch { return false } })
  useEffect(() => { try { localStorage.setItem('loja.cartDrawer', drawerOpen ? '1' : '0') } catch { /* ignora */ } }, [drawerOpen])
  useEffect(() => {
    if (!drawerOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.modal-backdrop') && setDrawerOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawerOpen])
  const [confirm, setConfirm] = useState<{ line?: ComandaLine } | null>(null)

  const pieces = useMemo(() => groupPieces(products), [products])
  const filtered = useMemo(() => {
    const q = norm(search.trim())
    return pieces.filter((pc) =>
      cats.every((c) => pc.categorias.includes(c)) &&
      (!q || norm([pc.nome, pc.cor, pc.sku_pai, ...pc.variants.map((v) => v.sku)].join(' ')).includes(q)))
  }, [pieces, search, cats])

  const filteredComandas = useMemo(() => {
    if (comandas.length <= 1) return comandas
    const q = norm(comandaFilter.trim())
    if (!q) return comandas
    return comandas.filter((c) => norm([`#${c.numero}`, c.numero, c.pessoa, c.nucleo].join(' ')).includes(q))
  }, [comandas, comandaFilter])

  const openSummaries = useMemo(() => new Map(comandas.map((c) => [c.id, summarizeComanda(c, products)])), [comandas, products])
  const summary = active ? openSummaries.get(active.id) ?? null : null
  const lines = summary?.lines ?? []
  const cart = useMemo<Record<string, number>>(
    () => Object.fromEntries((active?.itens ?? []).map((i) => [i.produto_id, i.quantidade])),
    [active],
  )
  const total = summary?.total ?? 0
  const pago = summary?.pago ?? 0
  const emFalta = summary?.emFalta ?? 0
  const descontoPromos = summary?.promocaoDesconto ?? 0
  const subtotal = summary?.subtotal ?? 0
  const discount = summary?.discount ?? { desconto: 0, total: 0, percent: 0 }
  const artigos = lines.reduce((n, l) => n + l.quantidade, 0)
  const acimaStock = (l: ComandaLine) => !stockIlimitado(l.product) && l.product.qtd < 0

  async function add(p: Product) {
    if (!active) return
    try {
      await addComandaItem(active.id, p.id, 1)
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  async function changeQty(productId: string, q: number) {
    if (!active) return
    try {
      await setComandaItemQty(active.id, productId, q)
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  async function removeLine(line: ComandaLine) {
    if (!active) return
    try {
      await removeComandaItem(active.id, line.product.id)
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  function changeDesconto(mode: DiscountMode, value: string) {
    if (!active) return
    void setComandaDesconto(active.id, mode, value).catch((e) => toast(errorMessage(e), 'error'))
  }

  function clearDesconto() {
    if (!active) return
    void setComandaDesconto(active.id, active.desconto_mode, '').catch((e) => toast(errorMessage(e), 'error'))
  }

  function saveObs() {
    if (!active || obsDraft === active.observacao) return
    void updateComanda(active.id, { observacao: obsDraft }).catch((e) => toast(errorMessage(e), 'error'))
  }

  async function closeComanda() {
    if (!active || !summary) return
    if (!summary.lines.length) return toast('A comanda não tem artigos.', 'error')
    if (summary.discount.error) return toast(`Desconto: ${summary.discount.error}`, 'error')
    if (summary.emFalta > 0) {
      const ok = await askConfirm({
        title: 'Fechar comanda com valor em falta?',
        message: `Comanda ${comandaLabel(active.numero)} (${active.pessoa}): ficam ${formatEuro(summary.emFalta)} em falta. Podes registar o pagamento mais tarde em Vendas.`,
        confirmLabel: 'Fechar comanda',
      })
      if (!ok) return
    }
    setBusy(true)
    try {
      const r = await fecharComanda(active.id)
      toast(`Comanda ${comandaLabel(r.numero)} fechada: ${formatEuro(r.total)}${r.emFalta > 0 ? ` (em falta ${formatEuro(r.emFalta)})` : ''}.`)
      setActiveId('')
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function cancelActive() {
    if (!active || !summary) return
    const pagamentos = active.pagamentos.length
    const ok = await askConfirm({
      title: 'Cancelar comanda?',
      message: `Comanda ${comandaLabel(active.numero)} (${active.pessoa}) com ${lines.length} artigo(s). O stock é reposto.${pagamentos ? ` Atenção: já existem ${pagamentos} pagamento(s) registado(s) (${formatEuro(summary.pago)}).` : ''}`,
      confirmLabel: 'Cancelar comanda',
      danger: true,
    })
    if (!ok) return
    try {
      await cancelComanda(active.id)
      toast('Comanda cancelada e stock reposto.')
      setActiveId('')
    } catch (e) {
      toast(errorMessage(e), 'error')
    }
  }

  if (!products.length) {
    return (
      <div className="empty">
        <p>Ainda não há produtos.</p>
        <button className="primary" onClick={() => goTo('produtos')}>Importar CSV de produtos</button>
      </div>
    )
  }

  const confirmLine = confirm?.line

  return (
    <div className="page">
      <section className="panel comandas-panel">
        <div className="row between wrap comandas-head">
          <h2>Comandas abertas</h2>
          <button className="primary" onClick={() => setNewOpen(true)}>+ Nova comanda</button>
        </div>
        {comandas.length > 1 && (
          <div className="comandas-filter">
            <input
              className="search comandas-search"
              value={comandaFilter}
              onChange={(e) => setComandaFilter(e.target.value)}
              placeholder="Filtrar por pessoa, nº ou núcleo…"
              aria-label="Filtrar comandas abertas"
            />
            {comandaFilter.trim() && (
              <button type="button" onClick={() => setComandaFilter('')}>Limpar</button>
            )}
          </div>
        )}
        <div className="comandas-list" role="tablist" aria-label="Comandas abertas">
          {filteredComandas.map((c) => {
            const s = openSummaries.get(c.id)!
            return (
              <button key={c.id} type="button" role="tab" aria-selected={c.id === activeId}
                className={`comanda-tab ${c.id === activeId ? 'on' : ''}`} onClick={() => setActiveId(c.id)}>
                <span className="comanda-num">{comandaLabel(c.numero)}</span>
                <strong>{c.pessoa}</strong>
                {c.nucleo && <span className="chip">{c.nucleo}</span>}
                <span className="comanda-total">{formatEuro(s.total)}</span>
                {s.emFalta > 0
                  ? <span className="badge warn">falta {formatEuro(s.emFalta)}</span>
                  : s.total > 0 ? <span className="badge">paga</span> : <span className="muted">vazia</span>}
              </button>
            )
          })}
          {!comandas.length && <p className="muted">Ainda não há comandas abertas.</p>}
          {comandas.length > 0 && !filteredComandas.length && <p className="muted">Nenhuma comanda encontrada.</p>}
        </div>
      </section>

      {!active || !summary ? (
        <div className="empty">
          <p>Não há comandas abertas.</p>
          <button className="primary" onClick={() => setNewOpen(true)}>Abrir comanda</button>
        </div>
      ) : (
        <div className={`pos ${drawerOpen ? 'drawer-open' : ''}`}>
          <section className="catalog">
            <div className="search-row">
              <input
                className="search"
                autoFocus
                placeholder="Procurar produto…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <CategoryFilter products={products} selected={cats} onChange={setCats} />
            </div>
            <div className="grid pieces">
              {filtered.map((pc) => <PieceCard key={pc.sku_pai} piece={pc} cart={cart} onAdd={add} />)}
              {!filtered.length && <p className="muted">Nenhum produto encontrado.</p>}
            </div>
          </section>

          {lines.length > 0 && (
            <button className="mobile-cart-bar" onClick={() => document.getElementById('carrinho')?.scrollIntoView({ behavior: 'smooth' })}>
              <span>Comanda {comandaLabel(active.numero)} · {artigos} artigo(s)</span>
              <strong>{formatEuro(total)} ↓</strong>
            </button>
          )}

          <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)} aria-hidden="true" />

          <button type="button" className="cart-toggle" onClick={() => setDrawerOpen(true)} aria-expanded={drawerOpen} aria-controls="carrinho">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6.2" /><circle cx="9" cy="20" r="1.4" /><circle cx="17" cy="20" r="1.4" />
            </svg>
            Comanda
            {artigos > 0 && <span className="cart-toggle-count">{artigos}</span>}
            <strong>{formatEuro(total)}</strong>
          </button>

          <aside className="cart" id="carrinho" aria-label={`Comanda ${comandaLabel(active.numero)}`}>
            <div className="cart-head">
              <h2>Comanda {comandaLabel(active.numero)}</h2>
              <button type="button" className="drawer-close" onClick={() => setDrawerOpen(false)} aria-label="Fechar comanda" title="Fechar (Esc)">
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>
            <div className="comanda-meta">
              <strong>{active.pessoa}</strong>
              {active.nucleo && <span className="chip">{active.nucleo}</span>}
            </div>
            {(!nomeValido(atividade) || !nomeValido(responsavel)) && (
              <div className="session-warning">
                Falta definir {!nomeValido(atividade) && 'a atividade'}{!nomeValido(atividade) && !nomeValido(responsavel) && ' e '}{!nomeValido(responsavel) && 'o responsável'}.
                <button type="button" className="small" onClick={() => goTo('config')}>Abrir Configurações</button>
              </div>
            )}
            {!lines.length && <p className="muted">Clica num produto para adicionar.</p>}
            <ul className="cart-lines">
              {lines.map((l) => (
                <li key={l.product.id} className={acimaStock(l) ? 'no-stock' : ''}>
                  <div className="line-info">
                    <strong>{l.product.nome}</strong>{[l.product.cor, l.product.tamanho].filter(Boolean).map((x) => <span key={x} className="muted"> · {x}</span>)}
                    {acimaStock(l) && (
                      <div className="stock-alert">
                        {l.product.qtd < 0 ? `Acima do stock (${l.product.qtd})` : 'Sem stock'}
                      </div>
                    )}
                    {l.desconto > 0 && <div className="badge">{promoLabel(l.product)} −{formatEuro(l.desconto)}</div>}
                  </div>
                  <QtyInput value={l.quantidade} onChange={(q) => changeQty(l.product.id, q)} />
                  <div className="line-total">{formatEuro(l.total)}</div>
                  <button
                    type="button"
                    className="line-delete"
                    onClick={() => setConfirm({ line: l })}
                    aria-label={`Apagar ${l.product.nome} ${l.product.tamanho}`}
                    title="Apagar da comanda"
                  >
                    <TrashIcon />
                  </button>
                </li>
              ))}
            </ul>

            <div className="buyer">
              <div className="field">
                <label htmlFor="observacao">
                  Observação{' '}
                  {lines.some(acimaStock)
                    ? <span className="stock-alert">(obrigatória para vender acima do stock)</span>
                    : <span className="muted">(opcional)</span>}
                </label>
                <textarea
                  id="observacao"
                  rows={2}
                  className={lines.some(acimaStock) && !obsDraft.trim() ? 'required-missing' : ''}
                  value={obsDraft}
                  onChange={(e) => { setObsDraft(e.target.value) }}
                  onBlur={saveObs}
                  placeholder="Ex.: peça reservada, stock chega amanhã…"
                />
              </div>
            </div>

            <DiscountBox
              mode={active.desconto_mode}
              value={active.desconto_valor}
              subtotal={subtotal}
              result={discount}
              onChange={changeDesconto}
              onClear={clearDesconto}
            />

            <div className="totals">
              {descontoPromos > 0 && <div className="muted">Promoções: −{formatEuro(descontoPromos)}</div>}
              {discount.desconto > 0 && (
                <>
                  <div className="muted">Subtotal: {formatEuro(subtotal)}</div>
                  <div className="discount-line">Desconto: −{formatEuro(discount.desconto)}</div>
                </>
              )}
              <div className="total">Total <span>{formatEuro(total)}</span></div>
              <div className="comanda-saldos">
                <span>Pago</span><strong>{formatEuro(pago)}</strong>
                <span>Em falta</span><strong className={emFalta > 0 ? 'falta' : 'pago'}>{formatEuro(emFalta)}</strong>
              </div>
            </div>

            {active.pagamentos.length > 0 && (
              <div className="pagamentos-list">
                <h3>Pagamentos</h3>
                <ul>
                  {active.pagamentos.map((p) => (
                    <li key={p.id}>
                      <span>{fmtTime(p.data)} · {p.metodo}</span>
                      <strong>{formatEuro(p.valor)}</strong>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="row">
              <button className="primary grow" onClick={() => setPaymentOpen(true)} disabled={!lines.length || emFalta <= 0 || Boolean(discount.error)}>
                Registar pagamento
              </button>
            </div>
            <div className="row">
              <button className="danger" onClick={cancelActive} disabled={busy}>Cancelar</button>
              <button className="primary grow" onClick={closeComanda} disabled={!lines.length || busy}>
                Fechar comanda
              </button>
            </div>
          </aside>

          {confirmLine && (
            <ConfirmModal
              title="Apagar artigo da comanda?"
              confirmLabel="Apagar"
              danger
              onCancel={() => setConfirm(null)}
              onConfirm={() => { setConfirm(null); void removeLine(confirmLine) }}
            >
              <strong>{confirmLine.quantidade}× {confirmLine.product.nome}</strong>
              {confirmLine.product.tamanho && ` · ${confirmLine.product.tamanho}`} — {formatEuro(confirmLine.total)}
            </ConfirmModal>
          )}
        </div>
      )}

      {newOpen && (
        <ComandaFormModal
          onClose={() => setNewOpen(false)}
          onCreated={(id) => { setNewOpen(false); setActiveId(id) }}
        />
      )}
      {paymentOpen && active && summary && (
        <PaymentModal comandaId={active.id} emFalta={emFalta} onClose={() => setPaymentOpen(false)} />
      )}
    </div>
  )
}
