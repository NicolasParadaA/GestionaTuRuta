/**
 * Roving tabindex navigation for a horizontal tablist: ArrowLeft/Right wrap around the tab
 * order, Home/End jump to the edges, and any other key leaves the active tab untouched.
 */
export function tabIdAfterKey<T extends string>(
  tabIds: readonly T[],
  currentId: T,
  key: string,
): T | null {
  if (tabIds.length === 0) return null
  const index = tabIds.indexOf(currentId)
  if (index === -1) return null

  if (key === 'Home') return tabIds[0] ?? null
  if (key === 'End') return tabIds[tabIds.length - 1] ?? null
  if (key === 'ArrowRight') return tabIds[(index + 1) % tabIds.length] ?? null
  if (key === 'ArrowLeft') return tabIds[(index - 1 + tabIds.length) % tabIds.length] ?? null
  return null
}
