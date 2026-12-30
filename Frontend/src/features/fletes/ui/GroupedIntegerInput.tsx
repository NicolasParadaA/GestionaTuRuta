import { useLayoutEffect, useRef } from 'react'
import { InputText } from 'primereact/inputtext'
import { formatGroupedIntegerInputWithCaret } from '../domain/groupedInteger'

type Props = {
  id: string
  className: string
  value: string
  onValueChange: (value: string) => void
  name?: string
  placeholder?: string
  disabled?: boolean
}

/** Controlled text input that groups integer digits with thousands dots and restores the caret. */
export function GroupedIntegerInput({
  id,
  className,
  value,
  onValueChange,
  name,
  placeholder,
  disabled,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const pendingCaretRef = useRef<number | null | undefined>(undefined)

  useLayoutEffect(() => {
    const caret = pendingCaretRef.current
    if (caret === undefined) return
    pendingCaretRef.current = undefined
    if (caret === null) return
    const input = inputRef.current
    if (input !== null) input.setSelectionRange(caret, caret)
  }, [value])

  return (
    <InputText
      ref={inputRef}
      id={id}
      className={className}
      name={name}
      type="text"
      inputMode="decimal"
      placeholder={placeholder}
      value={value}
      disabled={disabled}
      onChange={(event) => {
        const input = event.currentTarget
        const formatted = formatGroupedIntegerInputWithCaret(input.value, input.selectionStart)
        if (formatted.value !== value) pendingCaretRef.current = formatted.caret
        onValueChange(formatted.value)
      }}
    />
  )
}
