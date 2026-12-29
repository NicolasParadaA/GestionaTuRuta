import { expect, test, type APIRequestContext, type Locator, type Page } from './fixtures'
import { boxOf, seedApiTripsWithExpenses, seedTrip } from './support'

/**
 * T12 (S16): porcentajes permanentes sobre la torta de distribución del valor de fletes.
 *
 * Las porciones de al menos 8% muestran su porcentaje dentro de la porción con contraste legible;
 * las más angostas lo muestran afuera con una línea guía anclada en su porción, separadas
 * verticalmente por lado y dentro del SVG en 390 y 320. El overlay es aria-hidden y no intercepta
 * el puntero; una sola porción llena muestra 100% centrado y las porciones en cero no agregan
 * etiqueta. Los estados vacío y pérdida no dibujan etiquetas.
 *
 * T13 (S17): los porcentajes usan peso normal/medio (400–500), sin halo ni contorno visible, y
 * mantienen contraste >= 4.5 contra el fondo real de su porción (opacidad 80% inactiva u 100%
 * activa compuesta sobre el blanco) o contra el blanco cuando la etiqueta va afuera.
 * S20: al seleccionar cualquier porción, su porcentaje interior pasa a blanco; ámbar y verde usan
 * un tono activo más oscuro para conservar el contraste. Las etiquetas externas siguen oscuras.
 */

type Box = { x: number; y: number; width: number; height: number }
type Color = { r: number; g: number; b: number; a: number }

type LabelSnapshot = {
  text: string
  box: Box
  userCenter: { x: number; y: number }
  fill: Color
  stroke: Color
  strokeWidth: number
  strokeVisible: boolean
  textShadow: string
  filter: string
  fontWeight: number
  fontSize: number
  matchingShapeFound: boolean
  insideMatchingSlice: boolean
  distanceRatio: number | null
  shapeFill: Color | null
  shapeOpacity: number | null
}

type GeometrySnapshot = {
  viewBox: Box
  svgBox: Box
  overlayAriaHidden: string | null
  overlayPointerEvents: string | null
  labels: LabelSnapshot[]
  leaders: { points: { x: number; y: number }[]; box: Box; stroke: Color; strokeWidth: number }[]
}

const chartRegion = (page: Page) =>
  page.getByRole('main').getByRole('region', { name: 'Distribución del valor de los fletes' })

const chartSvg = (page: Page) => chartRegion(page).locator('svg')

const detailRegion = (page: Page) =>
  chartRegion(page).getByRole('status', { name: 'Detalle de la porción' })

const pieLabels = (page: Page) => chartSvg(page).locator('text')

const selectMonth = async (page: Page, month: string) => {
  const input = page.getByLabel('Mes', { exact: true })
  await expect(input).toBeVisible()
  await input.fill(month)
}

const geometryOf = (page: Page): Promise<GeometrySnapshot> =>
  chartSvg(page).evaluate((svgElement) => {
    const svg = svgElement as SVGSVGElement
    const viewBox = svg.viewBox.baseVal
    const ctm = svg.getScreenCTM()
    if (ctm === null) throw new Error('el SVG no tiene matriz de pantalla')
    const inverse = ctm.inverse()

    const userPointOf = (clientX: number, clientY: number) => {
      const point = svg.createSVGPoint()
      point.x = clientX
      point.y = clientY
      const user = point.matrixTransform(inverse)
      return { x: user.x, y: user.y }
    }

    const colorOf = (value: string) => {
      const canvas = document.createElement('canvas')
      canvas.width = 1
      canvas.height = 1
      const context = canvas.getContext('2d')
      if (context === null) throw new Error('no se pudo crear el lienzo de color')
      context.fillStyle = value
      context.fillRect(0, 0, 1, 1)
      const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data
      return { r, g, b, a }
    }

    const boxOfElement = (element: Element): Box => {
      const rect = element.getBoundingClientRect()
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
    }

    const shapes = Array.from(
      svg.querySelectorAll<SVGGeometryElement>('path[aria-label], circle[aria-label]'),
    )

    const labels = Array.from(svg.querySelectorAll('text')).map((text) => {
      const box = boxOfElement(text)
      const userCenter = userPointOf(box.x + box.width / 2, box.y + box.height / 2)
      const content = text.textContent ?? ''
      const shape = shapes.find((candidate) =>
        (candidate.getAttribute('aria-label') ?? '').includes(
          `(${content} del valor de fletes)`,
        ),
      )

      let insideMatchingSlice = false
      let distanceRatio: number | null = null
      if (shape !== undefined) {
        insideMatchingSlice = shape.isPointInFill(new DOMPoint(userCenter.x, userCenter.y))
        if (shape.tagName.toLowerCase() === 'circle') {
          const cx = Number(shape.getAttribute('cx'))
          const cy = Number(shape.getAttribute('cy'))
          const r = Number(shape.getAttribute('r'))
          distanceRatio = Math.hypot(userCenter.x - cx, userCenter.y - cy) / r
        } else {
          const d = shape.getAttribute('d') ?? ''
          const match = /^M\s*([\d.-]+)\s+([\d.-]+).*?A\s*([\d.]+)/.exec(d)
          if (match !== null) {
            const cx = Number(match[1])
            const cy = Number(match[2])
            const r = Number(match[3])
            distanceRatio = Math.hypot(userCenter.x - cx, userCenter.y - cy) / r
          }
        }
      }

      const style = window.getComputedStyle(text)
      const stroke = colorOf(style.stroke)
      const strokeWidth = Number.parseFloat(style.strokeWidth)
      const strokePaint = style.stroke.trim().toLowerCase()
      const shapeStyle = shape === undefined ? null : window.getComputedStyle(shape)
      return {
        text: content,
        box,
        userCenter,
        fill: colorOf(style.fill),
        stroke,
        strokeWidth,
        strokeVisible:
          strokePaint !== 'none' &&
          strokePaint !== 'transparent' &&
          strokeWidth > 0 &&
          stroke.a > 0,
        textShadow: style.textShadow,
        filter: style.filter,
        fontWeight: Number(style.fontWeight),
        fontSize: Number.parseFloat(style.fontSize),
        matchingShapeFound: shape !== undefined,
        insideMatchingSlice,
        distanceRatio,
        shapeFill: shapeStyle === null ? null : colorOf(shapeStyle.fill),
        shapeOpacity: shapeStyle === null ? null : Number.parseFloat(shapeStyle.opacity),
      }
    })

    const leaders = Array.from(svg.querySelectorAll('polyline')).map((line) => {
      const points = (line.getAttribute('points') ?? '')
        .trim()
        .split(/\s+/)
        .map((pair) => {
          const [x = '0', y = '0'] = pair.split(',')
          return { x: Number(x), y: Number(y) }
        })
      const style = window.getComputedStyle(line)
      return {
        points,
        box: boxOfElement(line),
        stroke: colorOf(style.stroke),
        strokeWidth: Number.parseFloat(style.strokeWidth),
      }
    })

    const overlay = svg.querySelector('g[aria-hidden="true"]')
    return {
      viewBox: { x: viewBox.x, y: viewBox.y, width: viewBox.width, height: viewBox.height },
      svgBox: boxOfElement(svg),
      overlayAriaHidden: overlay?.getAttribute('aria-hidden') ?? null,
      overlayPointerEvents:
        overlay === null ? null : window.getComputedStyle(overlay).pointerEvents,
      labels,
      leaders,
    }
  })

const WHITE: Color = { r: 255, g: 255, b: 255, a: 255 }

const relativeLuminance = (color: Color): number => {
  const linear = (value: number) => {
    const channel = value / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(color.r) + 0.7152 * linear(color.g) + 0.0722 * linear(color.b)
}

const contrastRatio = (first: Color, second: Color): number => {
  const firstLuminance = relativeLuminance(first)
  const secondLuminance = relativeLuminance(second)
  const lighter = Math.max(firstLuminance, secondLuminance)
  const darker = Math.min(firstLuminance, secondLuminance)
  return (lighter + 0.05) / (darker + 0.05)
}

const compositeOver = (foreground: Color, background: Color, opacity: number): Color => ({
  r: foreground.r * opacity + background.r * (1 - opacity),
  g: foreground.g * opacity + background.g * (1 - opacity),
  b: foreground.b * opacity + background.b * (1 - opacity),
  a: 255,
})

const renderedBackdropOf = (label: LabelSnapshot): Color => {
  if (!label.insideMatchingSlice) return WHITE
  if (label.shapeFill === null || label.shapeOpacity === null) {
    throw new Error(`sin fondo renderizado para ${label.text}`)
  }
  return compositeOver(label.shapeFill, WHITE, label.shapeOpacity)
}

const expectReadableLabel = (label: LabelSnapshot) => {
  expect(label.fontWeight).toBeGreaterThanOrEqual(400)
  expect(label.fontWeight).toBeLessThanOrEqual(500)
  expect(label.strokeVisible).toBe(false)
  expect(label.textShadow).toBe('none')
  expect(label.filter).toBe('none')
  expect(label.fill.a).toBe(255)
  expect(contrastRatio(label.fill, renderedBackdropOf(label))).toBeGreaterThanOrEqual(4.5)
  expect(label.fontSize).toBeGreaterThanOrEqual(10)
  expect(label.fontSize).toBeLessThanOrEqual(11.5)
}

const expectNoFocusOutline = async (shape: Locator) => {
  const ring = await shape.evaluate((element) => {
    const style = window.getComputedStyle(element)
    return { style: style.outlineStyle, width: Number.parseFloat(style.outlineWidth) }
  })
  expect(ring.style === 'none' || ring.width === 0).toBe(true)
}

const expectWithinSvgAndViewport = (geometry: GeometrySnapshot, viewportWidth: number) => {
  for (const label of geometry.labels) {
    expect(label.box.x).toBeGreaterThanOrEqual(geometry.svgBox.x - 0.75)
    expect(label.box.y).toBeGreaterThanOrEqual(geometry.svgBox.y - 0.75)
    expect(label.box.x + label.box.width).toBeLessThanOrEqual(
      geometry.svgBox.x + geometry.svgBox.width + 0.75,
    )
    expect(label.box.y + label.box.height).toBeLessThanOrEqual(
      geometry.svgBox.y + geometry.svgBox.height + 0.75,
    )
    expect(label.box.x).toBeGreaterThanOrEqual(-0.5)
    expect(label.box.x + label.box.width).toBeLessThanOrEqual(viewportWidth + 0.5)
    const visualFontSize = label.fontSize * (geometry.svgBox.width / geometry.viewBox.width)
    expect(visualFontSize).toBeGreaterThanOrEqual(10)
  }
  expect(geometry.svgBox.x).toBeGreaterThanOrEqual(0)
  expect(geometry.svgBox.x + geometry.svgBox.width).toBeLessThanOrEqual(viewportWidth + 0.5)
}

const expectNoLabelOverlaps = (labels: readonly LabelSnapshot[]) => {
  for (let index = 0; index < labels.length; index += 1) {
    for (let otherIndex = index + 1; otherIndex < labels.length; otherIndex += 1) {
      const first = labels[index]
      const second = labels[otherIndex]
      if (first === undefined || second === undefined) continue
      const overlap =
        first.box.x < second.box.x + second.box.width &&
        first.box.x + first.box.width > second.box.x &&
        first.box.y < second.box.y + second.box.height &&
        first.box.y + first.box.height > second.box.y
      expect(overlap, `${first.text} se solapa con ${second.text}`).toBe(false)
    }
  }
}

const seedDecember = async (
  page: Page,
  request: APIRequestContext,
  freightValue: number,
  fuelAmount: number,
) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'flete-distribucion',
      date: '2026-12-01',
      deliveryDate: '2026-12-10',
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'Asfalto',
      freightValue,
      fuelLoads:
        fuelAmount > 0
          ? [
              {
                id: 'carga-distribucion',
                odometer: 1000,
                liters: 100,
                amount: fuelAmount,
                paymentMethod: 'cash',
              },
            ]
          : [],
    }),
  ])
}

test('en escritorio las etiquetas de porcentaje quedan dentro de su porción, legibles y sin interceptar el hover', async ({
  page,
  request,
}) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedDecember(page, request, 1000000, 200000)
  await page.goto('/utilidad')
  await selectMonth(page, '2026-12')

  const chart = chartRegion(page)
  await expect(chart).toBeVisible()
  await expect(pieLabels(page)).toHaveText(['13%', '8,7%', '20%', '58,3%'])
  for (const text of ['13%', '8,7%', '20%', '58,3%']) {
    await expect(chartSvg(page).getByText(text, { exact: true })).toBeVisible()
  }

  const geometry = await geometryOf(page)
  expect(geometry.overlayAriaHidden).toBe('true')
  expect(geometry.overlayPointerEvents).toBe('none')
  expect(geometry.leaders).toHaveLength(0)
  expect(geometry.labels).toHaveLength(4)

  for (const label of geometry.labels) {
    expect(label.matchingShapeFound).toBe(true)
    expect(label.insideMatchingSlice).toBe(true)
    expect(label.distanceRatio).not.toBeNull()
    if (label.distanceRatio === null) throw new Error(`sin distancia para ${label.text}`)
    expect(label.distanceRatio).toBeGreaterThan(0.5)
    expect(label.distanceRatio).toBeLessThan(0.8)
    expectReadableLabel(label)
  }
  expectNoLabelOverlaps(geometry.labels)

  // Cada porción se vuelve activa por turno: su etiqueta y las de las porciones inactivas deben
  // mantener contraste contra la opacidad realmente renderizada (100% activa, 80% inactiva).
  const legend = chartRegion(page).getByRole('list', { name: 'Porciones de la distribución' })
  const selectedPercentBySlice: Record<string, string> = {
    'Arriendo de rampla': '13%',
    Comisión: '8,7%',
    'Gastos reales': '20%',
    Utilidad: '58,3%',
  }
  for (const sliceLabel of ['Arriendo de rampla', 'Comisión', 'Gastos reales', 'Utilidad']) {
    await legend.getByRole('button', { name: new RegExp(`^${sliceLabel}:`) }).click()
    await page.waitForFunction((label) => {
      const shapes = Array.from(
        document.querySelectorAll('svg path[aria-label], svg circle[aria-label]'),
      )
      const target = shapes.find((shape) =>
        (shape.getAttribute('aria-label') ?? '').startsWith(`${label}:`),
      )
      if (target === undefined) return false
      const targetSettled =
        Math.abs(Number.parseFloat(window.getComputedStyle(target).opacity) - 1) < 0.001
      const othersSettled = shapes.every((shape) => {
        if (shape === target) return true
        const opacity = Number.parseFloat(window.getComputedStyle(shape).opacity)
        return Math.abs(opacity - 0.8) < 0.001
      })
      return targetSettled && othersSettled
    }, sliceLabel)
    const stateGeometry = await geometryOf(page)
    for (const label of stateGeometry.labels) expectReadableLabel(label)
    const activeLabel = stateGeometry.labels.find(
      (label) => label.text === selectedPercentBySlice[sliceLabel],
    )
    expect(activeLabel, `falta la etiqueta activa de ${sliceLabel}`).toBeDefined()
    expect(activeLabel?.insideMatchingSlice).toBe(true)
    expect(activeLabel?.fill).toEqual(WHITE)
  }

  const commissionLabel = chartSvg(page).getByText('8,7%', { exact: true })
  const labelBox = await boxOf(commissionLabel)
  const center = {
    x: labelBox.x + labelBox.width / 2,
    y: labelBox.y + labelBox.height / 2,
  }
  const hitTag = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.tagName.toLowerCase() ?? '',
    center,
  )
  expect(hitTag).toBe('path')

  await page.mouse.move(center.x, center.y)
  const detail = detailRegion(page)
  await expect(detail).toContainText('Comisión')
  await expect(detail).toContainText('$87.000')
  await expect(detail).toContainText('8,7% del valor de fletes')

  await page.mouse.click(center.x, center.y)
  const commissionShape = chartSvg(page).locator('path[aria-label^="Comisión:"]')
  await expect(commissionShape).toHaveAttribute('aria-pressed', 'true')
  expect(await commissionShape.evaluate((element) => element === document.activeElement)).toBe(
    true,
  )
  await expectNoFocusOutline(commissionShape)

  await page.keyboard.press('Tab')
  const focusedShape = chartSvg(page).locator('path:focus')
  await expect(focusedShape).toHaveCount(1)
  await expect(focusedShape).toHaveAttribute('aria-pressed', 'true')
  await expect(detail).toContainText('Gastos reales')
  await expectNoFocusOutline(focusedShape)
})

test('una porción menor al 8% usa etiqueta externa con línea guía y en 390 y 320 no se solapa ni se recorta', async ({
  page,
  request,
}) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 390, height: 844 })
  await seedDecember(page, request, 1000000, 750000)
  await page.goto('/utilidad')
  await selectMonth(page, '2026-12')

  const expectedTexts = ['13%', '8,7%', '75%', '3,3%']
  await expect(pieLabels(page)).toHaveText(expectedTexts)

  const checkViewport = async (viewportWidth: number) => {
    const geometry = await geometryOf(page)
    expect(geometry.overlayAriaHidden).toBe('true')
    expect(geometry.overlayPointerEvents).toBe('none')
    expect(geometry.labels.map((label) => label.text)).toEqual(expectedTexts)
    expect(geometry.leaders).toHaveLength(1)

    const tiny = geometry.labels.find((label) => label.text === '3,3%')
    if (tiny === undefined) throw new Error('falta la etiqueta de la porción angosta')
    expect(tiny.matchingShapeFound).toBe(true)
    expect(tiny.insideMatchingSlice).toBe(false)
    expect(tiny.distanceRatio).not.toBeNull()
    if (tiny.distanceRatio === null) throw new Error('sin distancia para la porción angosta')
    expect(tiny.distanceRatio).toBeGreaterThan(1)

    for (const label of geometry.labels) {
      expect(label.matchingShapeFound).toBe(true)
      if (label.text !== '3,3%') expect(label.insideMatchingSlice).toBe(true)
      expectReadableLabel(label)
    }
    expectNoLabelOverlaps(geometry.labels)
    expectWithinSvgAndViewport(geometry, viewportWidth)

    const leader = geometry.leaders[0]
    if (leader === undefined) throw new Error('falta la línea guía')
    expect(leader.points).toHaveLength(3)
    expect(leader.strokeWidth).toBeGreaterThanOrEqual(1)
    expect(leader.stroke.a).toBe(255)
    expect(contrastRatio(leader.stroke, WHITE)).toBeGreaterThanOrEqual(4.5)
    for (const point of leader.points) {
      expect(point.x).toBeGreaterThanOrEqual(geometry.viewBox.x)
      expect(point.x).toBeLessThanOrEqual(geometry.viewBox.x + geometry.viewBox.width)
      expect(point.y).toBeGreaterThanOrEqual(geometry.viewBox.y)
      expect(point.y).toBeLessThanOrEqual(geometry.viewBox.y + geometry.viewBox.height)
    }
    expect(leader.box.x).toBeGreaterThanOrEqual(geometry.svgBox.x - 0.75)
    expect(leader.box.x + leader.box.width).toBeLessThanOrEqual(
      geometry.svgBox.x + geometry.svgBox.width + 0.75,
    )
    expect(leader.box.y).toBeGreaterThanOrEqual(geometry.svgBox.y - 0.75)
    expect(leader.box.y + leader.box.height).toBeLessThanOrEqual(
      geometry.svgBox.y + geometry.svgBox.height + 0.75,
    )

    const leaderStartInside = await chartSvg(page).evaluate((svgElement) => {
      const svg = svgElement as SVGSVGElement
      const shape = svg.querySelector<SVGGeometryElement>('path[aria-label^="Utilidad:"]')
      const line = svg.querySelector('polyline')
      if (shape === null || line === null) return false
      const [first = ''] = (line.getAttribute('points') ?? '').trim().split(/\s+/)
      const [x = '0', y = '0'] = first.split(',')
      return shape.isPointInFill(new DOMPoint(Number(x), Number(y)))
    })
    expect(leaderStartInside).toBe(true)

    const pieDiameter = geometry.svgBox.width * (176 / geometry.viewBox.width)
    expect(pieDiameter).toBeGreaterThanOrEqual(170)

    const overflow = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
    }))
    expect(overflow.documentWidth).toBeLessThanOrEqual(overflow.viewportWidth)
    const chartBox = await boxOf(chartRegion(page))
    expect(chartBox.x).toBeGreaterThanOrEqual(0)
    expect(chartBox.x + chartBox.width).toBeLessThanOrEqual(viewportWidth + 0.5)
  }

  await checkViewport(390)
  await page.setViewportSize({ width: 320, height: 800 })
  await checkViewport(320)
})

test('cambiar el mes actualiza las etiquetas de porcentaje del gráfico', async ({
  page,
  request,
}) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'flete-diciembre',
      date: '2026-12-01',
      deliveryDate: '2026-12-10',
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'Asfalto',
      freightValue: 1000000,
      fuelLoads: [
        {
          id: 'carga-diciembre',
          odometer: 1000,
          liters: 100,
          amount: 200000,
          paymentMethod: 'cash',
        },
      ],
    }),
    seedTrip({
      id: 'flete-noviembre',
      date: '2026-11-01',
      deliveryDate: '2026-11-20',
      origin: 'Santiago',
      destination: 'Talca',
      product: 'Asfalto',
      freightValue: 2000000,
      fuelLoads: [
        {
          id: 'carga-noviembre',
          odometer: 2000,
          liters: 50,
          amount: 100000,
          paymentMethod: 'shell',
        },
      ],
    }),
  ])
  await page.goto('/utilidad')
  await selectMonth(page, '2026-12')
  await expect(pieLabels(page)).toHaveText(['13%', '8,7%', '20%', '58,3%'])

  await selectMonth(page, '2026-11')
  await expect(pieLabels(page)).toHaveText(['13%', '8,7%', '5%', '73,3%'])

  const geometry = await geometryOf(page)
  expect(geometry.leaders).toHaveLength(1)
  const five = geometry.labels.find((label) => label.text === '5%')
  if (five === undefined) throw new Error('falta la etiqueta de 5%')
  expect(five.matchingShapeFound).toBe(true)
  expect(five.insideMatchingSlice).toBe(false)
  for (const label of geometry.labels) {
    if (label.text === '5%') continue
    expect(label.insideMatchingSlice).toBe(true)
  }

  const leaderStartInside = await chartSvg(page).evaluate((svgElement) => {
    const svg = svgElement as SVGSVGElement
    const shape = svg.querySelector<SVGGeometryElement>('path[aria-label^="Gastos reales:"]')
    const line = svg.querySelector('polyline')
    if (shape === null || line === null) return false
    const [first = ''] = (line.getAttribute('points') ?? '').trim().split(/\s+/)
    const [x = '0', y = '0'] = first.split(',')
    return shape.isPointInFill(new DOMPoint(Number(x), Number(y)))
  })
  expect(leaderStartInside).toBe(true)
})

test('una sola porción al 100% muestra una única etiqueta centrada', async ({ page, request }) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedDecember(page, request, 1, 0)
  await page.goto('/utilidad')
  await selectMonth(page, '2026-12')

  await expect(chartSvg(page).locator('circle')).toHaveCount(1)
  await expect(pieLabels(page)).toHaveText(['100%'])

  const geometry = await geometryOf(page)
  expect(geometry.leaders).toHaveLength(0)
  expect(geometry.labels).toHaveLength(1)
  const label = geometry.labels[0]
  if (label === undefined) throw new Error('falta la etiqueta 100%')
  expect(label.matchingShapeFound).toBe(true)
  expect(label.insideMatchingSlice).toBe(true)
  expect(label.distanceRatio).not.toBeNull()
  if (label.distanceRatio === null) throw new Error('sin distancia para 100%')
  expect(label.distanceRatio).toBeLessThan(0.1)
  expectReadableLabel(label)
  expect(label.fill).toEqual(WHITE)
})

test('las porciones en cero se omiten y no generan etiqueta de porcentaje', async ({
  page,
  request,
}) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedDecember(page, request, 1000000, 0)
  await page.goto('/utilidad')
  await selectMonth(page, '2026-12')

  await expect(pieLabels(page)).toHaveText(['13%', '8,7%', '78,3%'])
  await expect(chartSvg(page).getByText('0%', { exact: true })).toHaveCount(0)

  const geometry = await geometryOf(page)
  expect(geometry.labels).toHaveLength(3)
  for (const label of geometry.labels) {
    expect(label.insideMatchingSlice).toBe(true)
  }
})

test('un mes vacío o una pérdida no muestran etiquetas de porcentaje', async ({
  page,
  request,
}) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedDecember(page, request, 1000000, 900000)
  await page.goto('/utilidad')
  await selectMonth(page, '2026-12')

  const chart = chartRegion(page)
  await expect(
    chart.getByText('Utilidad negativa: no se puede mostrar la torta', { exact: true }),
  ).toBeVisible()
  await expect(chart.locator('svg')).toHaveCount(0)
  await expect(chart.locator('svg text')).toHaveCount(0)

  await selectMonth(page, '2027-01')
  await expect(
    chart.getByText('No hay valor de fletes en este mes para distribuir.', { exact: true }),
  ).toBeVisible()
  await expect(chart.locator('svg')).toHaveCount(0)
  await expect(chart.locator('svg text')).toHaveCount(0)
})
