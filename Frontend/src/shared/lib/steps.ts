/**
 * Pure helpers for the horizontal step slider: position/neighbours of the active step and
 * roving-tabindex keyboard navigation over the step controls.
 */
export type StepPosition<T extends string> = {
  /** Zero-based index of the active step, or -1 when it is not in the list. */
  index: number
  /** One-based position for the «Paso N de M» indicator, or 0 when unknown. */
  position: number
  total: number
  previousId: T | null
  nextId: T | null
}

export function stepPositionOf<T extends string>(
  stepIds: readonly T[],
  activeId: T,
): StepPosition<T> {
  const total = stepIds.length
  const index = stepIds.indexOf(activeId)
  if (index === -1) {
    return { index: -1, position: 0, total, previousId: null, nextId: null }
  }
  return {
    index,
    position: index + 1,
    total,
    previousId: index > 0 ? (stepIds[index - 1] ?? null) : null,
    nextId: index < total - 1 ? (stepIds[index + 1] ?? null) : null,
  }
}

/** Accessible progress copy: «Paso 2 de 4», or an empty string if the active step is unknown. */
export function stepIndicatorLabelOf<T extends string>(
  stepIds: readonly T[],
  activeId: T,
): string {
  const { position, total } = stepPositionOf(stepIds, activeId)
  return position === 0 ? '' : `Paso ${position} de ${total}`
}

/**
 * Roving tabindex navigation for a horizontal step control row: ArrowLeft/Right wrap around the
 * step order, Home/End jump to the edges, and any other key leaves the active step untouched.
 */
export function stepIdAfterKey<T extends string>(
  stepIds: readonly T[],
  currentId: T,
  key: string,
): T | null {
  if (stepIds.length === 0) return null
  const index = stepIds.indexOf(currentId)
  if (index === -1) return null

  if (key === 'Home') return stepIds[0] ?? null
  if (key === 'End') return stepIds[stepIds.length - 1] ?? null
  if (key === 'ArrowRight') return stepIds[(index + 1) % stepIds.length] ?? null
  if (key === 'ArrowLeft') return stepIds[(index - 1 + stepIds.length) % stepIds.length] ?? null
  return null
}
