import { useId, useState } from 'react'

export type TagOption = { value: string; label: string }

type Props = {
  id: string
  /** What can still be added; the caller leaves out what's already picked. */
  options: readonly TagOption[]
  selected: readonly TagOption[]
  onAdd: (value: string) => void
  onRemove: (value: string) => void
  placeholder?: string
  describedBy?: string
}

/** A text field that holds its picks as tags and suggests more as you type (a multi-select combobox). */
export function TagPicker({
  id,
  options,
  selected,
  onAdd,
  onRemove,
  placeholder,
  describedBy,
}: Props) {
  const listId = useId()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  const q = query.trim().toLowerCase()
  const matches = options.filter((o) => o.label.toLowerCase().includes(q))
  const showList = open && matches.length > 0
  const activeOption = showList ? matches[Math.min(active, matches.length - 1)] : undefined

  function add(value: string) {
    onAdd(value)
    setQuery('')
    setActive(0)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setOpen(true)
      const step = e.key === 'ArrowDown' ? 1 : -1
      setActive((i) => (Math.min(i, matches.length - 1) + step + matches.length) % matches.length)
    } else if (e.key === 'Enter' && activeOption !== undefined) {
      e.preventDefault()
      add(activeOption.value)
    } else if (e.key === 'Escape' && open) {
      // Close the list without closing the form around it.
      e.stopPropagation()
      setOpen(false)
    } else if (e.key === 'Backspace' && query === '' && selected.length > 0) {
      onRemove(selected[selected.length - 1]?.value ?? '')
    }
  }

  return (
    <div className="tag-picker">
      <div className="tag-picker__box">
        {selected.map((tag) => (
          <span className="tag-picker__tag" key={tag.value}>
            {tag.label}
            <button
              type="button"
              className="tag-picker__remove"
              aria-label={`Remove ${tag.label}`}
              onClick={() => onRemove(tag.value)}
            >
              ×
            </button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            activeOption === undefined ? undefined : `${listId}-${activeOption.value}`
          }
          aria-describedby={describedBy}
          autoComplete="off"
          value={query}
          placeholder={selected.length === 0 ? placeholder : undefined}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={handleKeyDown}
        />
      </div>
      {showList && (
        <ul className="tag-picker__list" role="listbox" id={listId}>
          {matches.map((o) => (
            // The keyboard drives the combobox input (aria-activedescendant), not each option.
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events
            <li
              key={o.value}
              id={`${listId}-${o.value}`}
              role="option"
              aria-selected={o === activeOption}
              className="tag-picker__option"
              // Keep focus in the input, so the list stays open for the next pick.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => add(o.value)}
            >
              {o.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
