import { useMemo, useState } from 'react'
import { parseCategorias } from '../lib/categorias.ts'
import TrashIcon from './TrashIcon.tsx'

const LIMIT = 60
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * Categorias de um produto: etiquetas escolhidas + campo para escrever.
 * Enter (ou o botão +) junta o que foi escrito — se for uma categoria nova, fica criada ao guardar o produto.
 * `value`: lista de categorias; `draft`/`onDraft`: texto ainda por juntar (o formulário junta-o ao guardar).
 * Com muitas sugestões, só se mostram as que correspondem ao texto escrito (até 60), para não travar.
 */
interface Props {
  value: string[]
  onChange: (categorias: string[]) => void
  draft: string
  onDraft: (draft: string) => void
  sugestoes?: string[]
}

export default function CategoriasInput({ value, onChange, draft, onDraft, sugestoes = [] }: Props) {
  const [focused, setFocused] = useState(false)
  const add = (raw: string) => {
    const novas = parseCategorias(raw).filter((c) => !value.includes(c))
    if (novas.length) onChange([...value, ...novas])
    onDraft('')
  }
  const livres = useMemo(() => sugestoes.filter((c) => !value.includes(c)), [sugestoes, value])
  const indexed = useMemo(() => livres.map((c) => [c, norm(c)] as const), [livres])
  const matching = useMemo(() => {
    const q = norm(draft.trim())
    if (!q) return livres
    const starts: string[] = []
    const rest: string[] = []
    for (const [c, n] of indexed) {
      if (n.startsWith(q)) starts.push(c)
      else if (n.includes(q)) rest.push(c)
    }
    return [...starts, ...rest]
  }, [indexed, livres, draft])
  const visible = matching.slice(0, LIMIT)
  const escrito = parseCategorias(draft)[0]
  const nova = escrito && !sugestoes.includes(escrito) && !value.includes(escrito)

  return (
    <div className="span2 cat-input">
      <div className="cat-selected">
        {value.map((c) => (
          <span key={c} className="cat-chip on">
            {c}
            <button type="button" className="cat-chip-del" onClick={() => onChange(value.filter((x) => x !== c))} aria-label={`tirar ${c}`} title="Tirar deste produto">
              <TrashIcon size={12} />
            </button>
          </span>
        ))}
        {!value.length && <span className="muted">Sem categorias.</span>}
      </div>
      <div className="row">
        <input
          className="grow"
          list="cat-sugestoes"
          value={draft}
          onChange={(e) => onDraft(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault() // Enter junta a categoria em vez de guardar o produto
            add(draft)
          }}
          enterKeyHint="done"
          placeholder="Escreve e carrega Enter"
          aria-label="Adicionar categoria"
        />
        <datalist id="cat-sugestoes">{visible.map((c) => <option key={c} value={c} />)}</datalist>
        <button type="button" onClick={() => add(draft)} disabled={!escrito} aria-label="Juntar categoria">+</button>
      </div>
      {nova && focused && <span className="muted small">Enter cria a categoria nova <strong>{escrito}</strong>.</span>}
      {livres.length > 0 && (
        <div className="cat-quick">
          {visible.map((c) => (
            <button key={c} type="button" className="cat-chip" onClick={() => onChange([...value, c])}>+ {c}</button>
          ))}
          {!matching.length && <span className="muted small">Sem sugestões para “{draft.trim()}”.</span>}
          {matching.length > visible.length && (
            <span className="muted small">A mostrar {visible.length} de {matching.length} — escreve para filtrar.</span>
          )}
        </div>
      )}
    </div>
  )
}
