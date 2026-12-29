export type UtilityPiePoint = {
  x: number
  y: number
}

export type UtilityPieLabelInput = {
  id: string
  text: string
  percent: number
  startAngle: number
  endAngle: number
}

export type UtilityPieLabelPlacement = {
  id: string
  text: string
  placement: 'inside' | 'external'
  x: number
  y: number
  textAnchor: 'middle' | 'start' | 'end'
  leaderPoints: readonly UtilityPiePoint[] | null
}

/**
 * Geometría de la torta y de sus etiquetas (S16): el viewBox deja margen lateral para los
 * porcentajes externos sin encoger la torta, y el umbral de 8% decide qué porciones llevan su
 * porcentaje adentro y cuáles lo llevan afuera con una línea guía.
 */
export const utilityPieGeometry = {
  viewBox: '0 0 250 210',
  width: 250,
  height: 210,
  centerX: 125,
  centerY: 105,
  radius: 88,
  insideRadius: 58,
  fontSize: 11,
  insideThresholdPercent: 8,
  externalAnchorRadius: 82,
  externalKneeRadius: 88,
  externalTextOffset: 93,
  externalMinY: 14,
  externalMaxY: 196,
  externalMinGap: 16,
} as const

type ExternalSide = 'left' | 'right'

type ExternalCandidate = {
  slice: UtilityPieLabelInput
  midAngle: number
  side: ExternalSide
  rawY: number
}

const polarPointOf = (angle: number, radius: number): UtilityPiePoint => {
  const radians = ((angle - 90) * Math.PI) / 180
  return {
    x: utilityPieGeometry.centerX + radius * Math.cos(radians),
    y: utilityPieGeometry.centerY + radius * Math.sin(radians),
  }
}

const externalSideOf = (angle: number): ExternalSide =>
  Math.sin((angle * Math.PI) / 180) >= 0 ? 'right' : 'left'

const separatedExternalPositions = (
  candidates: readonly ExternalCandidate[],
): Map<string, { side: ExternalSide; y: number }> => {
  const placements = new Map<string, { side: ExternalSide; y: number }>()
  const { externalMinY, externalMaxY, externalMinGap } = utilityPieGeometry

  for (const side of ['left', 'right'] as const) {
    const group = candidates
      .filter((candidate) => candidate.side === side)
      .sort((first, second) => first.rawY - second.rawY)
    if (group.length === 0) continue

    const ys = group.map((candidate) =>
      Math.min(externalMaxY, Math.max(externalMinY, candidate.rawY)),
    )

    for (let index = 1; index < ys.length; index += 1) {
      const previous = ys[index - 1]
      if (previous === undefined) continue
      ys[index] = Math.max(ys[index] ?? externalMinY, previous + externalMinGap)
    }

    const lastIndex = ys.length - 1
    if ((ys[lastIndex] ?? externalMinY) > externalMaxY) {
      ys[lastIndex] = externalMaxY
      for (let index = lastIndex - 1; index >= 0; index -= 1) {
        const next = ys[index + 1]
        if (next === undefined) continue
        ys[index] = Math.min(ys[index] ?? externalMaxY, next - externalMinGap)
      }
    }

    if ((ys[0] ?? externalMaxY) < externalMinY) {
      ys[0] = externalMinY
      for (let index = 1; index < ys.length; index += 1) {
        const previous = ys[index - 1]
        if (previous === undefined) continue
        ys[index] = Math.max(ys[index] ?? externalMinY, previous + externalMinGap)
      }
    }

    for (const [index, candidate] of group.entries()) {
      placements.set(candidate.slice.id, {
        side,
        y: ys[index] ?? externalMinY,
      })
    }
  }

  return placements
}

/**
 * Ubica las etiquetas de porcentaje de la torta (S16): las porciones de al menos 8% quedan dentro
 * de su sector, en el radio medio; las más angostas van afuera con una línea guía anclada dentro
 * de su porción, separadas verticalmente por lado para no solaparse y sin salir del viewBox. Una
 * sola porción queda centrada con su 100%; las porciones en cero se omiten.
 */
export function utilityPieLabelsOf(
  slices: readonly UtilityPieLabelInput[],
  fullCircle: boolean,
): UtilityPieLabelPlacement[] {
  const visible = slices.filter((slice) => slice.percent > 0 && slice.endAngle > slice.startAngle)
  if (visible.length === 0) return []

  const only = visible[0]
  if (fullCircle && visible.length === 1 && only !== undefined) {
    return [
      {
        id: only.id,
        text: only.text,
        placement: 'inside',
        x: utilityPieGeometry.centerX,
        y: utilityPieGeometry.centerY,
        textAnchor: 'middle',
        leaderPoints: null,
      },
    ]
  }

  const externalCandidates: ExternalCandidate[] = []
  const placed = new Map<string, UtilityPieLabelPlacement>()

  for (const slice of visible) {
    const midAngle = (slice.startAngle + slice.endAngle) / 2
    if (slice.percent >= utilityPieGeometry.insideThresholdPercent) {
      const point = polarPointOf(midAngle, utilityPieGeometry.insideRadius)
      placed.set(slice.id, {
        id: slice.id,
        text: slice.text,
        placement: 'inside',
        x: point.x,
        y: point.y,
        textAnchor: 'middle',
        leaderPoints: null,
      })
      continue
    }

    const side = externalSideOf(midAngle)
    externalCandidates.push({
      slice,
      midAngle,
      side,
      rawY: polarPointOf(midAngle, utilityPieGeometry.externalKneeRadius).y,
    })
  }

  const externalPositions = separatedExternalPositions(externalCandidates)
  for (const candidate of externalCandidates) {
    const position = externalPositions.get(candidate.slice.id)
    if (position === undefined) continue

    const sideSign = position.side === 'right' ? 1 : -1
    const anchor = polarPointOf(candidate.midAngle, utilityPieGeometry.externalAnchorRadius)
    const knee = polarPointOf(candidate.midAngle, utilityPieGeometry.externalKneeRadius)
    const x = utilityPieGeometry.centerX + sideSign * utilityPieGeometry.externalTextOffset
    const leaderPoints: UtilityPiePoint[] = [
      anchor,
      { x: knee.x, y: position.y },
      { x: x - sideSign * 4, y: position.y },
    ]

    placed.set(candidate.slice.id, {
      id: candidate.slice.id,
      text: candidate.slice.text,
      placement: 'external',
      x,
      y: position.y,
      textAnchor: position.side === 'right' ? 'start' : 'end',
      leaderPoints,
    })
  }

  const labels: UtilityPieLabelPlacement[] = []
  for (const slice of visible) {
    const label = placed.get(slice.id)
    if (label !== undefined) labels.push(label)
  }
  return labels
}
