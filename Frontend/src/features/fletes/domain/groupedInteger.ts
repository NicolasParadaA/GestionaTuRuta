import { parseDecimal } from '../../../shared/lib/number'

const digitsPattern = /^\d+$/
const groupedDigitsPattern = /^\d{1,3}(?:\.\d{3})+$/
/** Transient state while typing a new digit at the end of an already grouped integer. */
const growingGroupedDigitsPattern = /^\d{1,3}(?:\.\d{3})*\.\d{4}$/

const groupThousands = (digits: string): string =>
  digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')

/**
 * Canonical digits of a non-negative safe integer written as plain digits or grouped with
 * thousands dots, or `null` when the text is anything else.
 */
function integerDigitsOf(value: string): string | null {
  const typed = value.trim()
  if (typed === '') return null
  const growingGroup = growingGroupedDigitsPattern.test(typed)
  if (!digitsPattern.test(typed) && !groupedDigitsPattern.test(typed) && !growingGroup) {
    return null
  }

  const digits = typed.replaceAll('.', '')
  const parsed = parseDecimal(growingGroup ? digits : typed)
  if (parsed === null || !Number.isFinite(parsed)) return null
  if (parsed < 0 || Object.is(parsed, -0)) return null
  if (!Number.isSafeInteger(parsed)) return null
  return digits.replace(/^0+(?=\d)/, '')
}

/**
 * Groups integer digits with es-CL thousands dots while typing (`1000` -> `1.000`). Empty stays
 * empty; decimals, negatives and invalid text are returned untouched so existing validation can
 * explain the error instead of silently rewriting them into another number.
 */
export function formatGroupedIntegerInput(value: string): string {
  if (value.trim() === '') return ''
  const digits = integerDigitsOf(value)
  return digits === null ? value : groupThousands(digits)
}

export type GroupedIntegerFormattedInput = {
  value: string
  caret: number | null
}

/**
 * Applies the integer grouping while keeping the caret next to the same count of digits that
 * were to its left; a null caret (for example after pasting) also stays null.
 */
export function formatGroupedIntegerInputWithCaret(
  value: string,
  caret: number | null,
): GroupedIntegerFormattedInput {
  const formatted = formatGroupedIntegerInput(value)
  if (formatted === value) return { value, caret }
  if (caret === null) return { value: formatted, caret: null }

  const clamped = Math.min(Math.max(0, Math.trunc(caret)), value.length)
  const digitsBefore = value
    .slice(0, clamped)
    .replaceAll('.', '')
    .replace(/\D/g, '').length

  let index = 0
  let seen = 0
  while (index < formatted.length && seen < digitsBefore) {
    if (formatted[index] !== '.') seen += 1
    index += 1
  }
  return { value: formatted, caret: index }
}
