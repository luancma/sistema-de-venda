import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useQuery } from '../db/useDb.ts'
import { listNucleos, createComanda } from '../db/repo.ts'
import { useToast } from './Toast.tsx'
import { useSessao, nomeValido, sessaoValida } from '../lib/sessionStore.ts'
import { errorMessage } from '../lib/errors.ts'
import NucleosModal from './NucleosModal.tsx'

/** Janela para abrir uma nova comanda (uma pessoa; núcleo opcional). */
export default function ComandaFormModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const toast = useToast()
  const nucleos = useQuery(listNucleos)
  const { responsavel, atividade } = useSessao()
  const [pessoa, setPessoa] = useState('')
  const [nucleo, setNucleo] = useState('')
  const [observacao, setObservacao] = useState('')
  const [nucleosOpen, setNucleosOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => { inputRef.current?.focus() }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !nucleosOpen) closeRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [nucleosOpen])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!nomeValido(pessoa)) return toast('Indica o nome da pessoa da comanda.', 'error')
    if (!sessaoValida({ atividade, responsavel })) return toast('Define a atividade e o responsável em Configurações.', 'error')
    setBusy(true)
    try {
      const id = await createComanda({ pessoa, nucleo, responsavel, atividade, observacao })
      toast(`Comanda aberta para ${pessoa.trim()}.`)
      onCreated(id)
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="modal-backdrop" onClick={onClose}>
        <div className="modal" role="dialog" aria-modal="true" aria-labelledby="comanda-form-title" onClick={(e) => e.stopPropagation()}>
          <h2 id="comanda-form-title">Nova comanda</h2>
          <form className="field" onSubmit={submit}>
            <label>
              Pessoa *
              <input ref={inputRef} value={pessoa} onChange={(e) => setPessoa(e.target.value)} placeholder="Nome da pessoa" />
            </label>
            <div className="field">
              <label htmlFor="comanda-nucleo">Núcleo <span className="muted">(opcional)</span></label>
              <div className="row">
                {nucleos.length > 0 && (
                  <select id="comanda-nucleo" className="grow" value={nucleo} onChange={(e) => setNucleo(e.target.value)}>
                    <option value="">— sem núcleo —</option>
                    {nucleos.map((n) => <option key={n}>{n}</option>)}
                  </select>
                )}
                <button type="button" className={nucleos.length ? '' : 'grow'} onClick={() => setNucleosOpen(true)}>
                  {nucleos.length ? '+ Novo' : '+ Criar núcleo'}
                </button>
              </div>
            </div>
            <label>
              Observação <span className="muted">(opcional)</span>
              <textarea rows={2} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
            </label>
            <div className="row between">
              <button type="button" onClick={onClose}>Cancelar</button>
              <button type="submit" className="primary" disabled={busy || !pessoa.trim()}>Abrir comanda</button>
            </div>
          </form>
        </div>
      </div>
      {nucleosOpen && (
        <NucleosModal onClose={() => setNucleosOpen(false)} onAdded={(n) => setNucleo(n)} />
      )}
    </>
  )
}
