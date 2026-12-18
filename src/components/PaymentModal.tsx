import { useEffect, useRef, useState, type FormEvent } from 'react'
import { addComandaPagamento } from '../db/repo.ts'
import { formatEuro, parseDecimal } from '../lib/pricing.ts'
import { PAYMENT_METHODS } from '../lib/comanda.ts'
import { useSessao } from '../lib/sessionStore.ts'
import { useToast } from './Toast.tsx'
import { errorMessage } from '../lib/errors.ts'
import type { PaymentMethod } from '../types.ts'

interface Props {
  comandaId: string
  emFalta: number
  onClose: () => void
}

/** Janela para registar um pagamento (total ou parcial) numa comanda. */
export default function PaymentModal({ comandaId, emFalta, onClose }: Props) {
  const toast = useToast()
  const { responsavel } = useSessao()
  const [valor, setValor] = useState(emFalta.toFixed(2).replace('.', ','))
  const [metodo, setMetodo] = useState<PaymentMethod>('Dinheiro')
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    const n = parseDecimal(valor)
    if (n == null || n <= 0) return toast('Introduz um valor de pagamento válido.', 'error')
    setBusy(true)
    try {
      await addComandaPagamento(comandaId, { valor, metodo, responsavel })
      toast(`Pagamento de ${formatEuro(n)} registado.`)
      onClose()
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal confirm" role="dialog" aria-modal="true" aria-labelledby="payment-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="payment-title">Registar pagamento</h2>
        <p className="muted">Em falta: <strong>{formatEuro(emFalta)}</strong></p>
        <form className="field" onSubmit={submit}>
          <label>
            Valor
            <input ref={inputRef} inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" />
          </label>
          <label>
            Método
            <select value={metodo} onChange={(e) => setMetodo(e.target.value as PaymentMethod)}>
              {PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}
            </select>
          </label>
          <div className="row between">
            <button type="button" onClick={onClose}>Cancelar</button>
            <button type="submit" className="primary" disabled={busy}>Registar</button>
          </div>
        </form>
      </div>
    </div>
  )
}
