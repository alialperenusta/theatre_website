interface CharacterDef {
  kisa?: string
  renk?: string
}

interface RawPlacementObj {
  yer: string
  durum?: string
  not?: string
}

type RawPlacement = string | RawPlacementObj

interface RawMovement {
  karakter: string
  kaynak?: string
  hedef?: string
  yer?: string
  durum?: string
  not?: string
}

interface RawStep {
  baslik?: string
  tetikleyici?: string
  not?: string
  tamYerlesim?: boolean
  yerlesim?: Record<string, RawPlacement>
  hareketler?: RawMovement[]
}

interface RawScene {
  id?: string
  etiket?: string
  baslik: string
  not?: string
  yerlesim?: Record<string, RawPlacement>
  adimlar?: RawStep[]
}

interface SahnelerData {
  karakterler?: Record<string, CharacterDef>
  noktalar?: Record<string, [number, number]>
  sahneler: RawScene[]
}

interface ActorState {
  yer: string
  durum?: string
  not?: string
}

interface ComputedTransition {
  karakter: string
  kaynak?: string
  hedef: string
  durum?: string
  not?: string
}

interface ComputedStep {
  baslik: string
  tetikleyici?: string
  not?: string
  placements: Map<string, ActorState>
  transitions: ComputedTransition[]
}

const SVG_NS = "http://www.w3.org/2000/svg"

const FIXED_POINTS: Record<string, [number, number]> = {
  BAR: [218, 132],
  "KOL-sol": [385, 142],
  "KOL-orta": [458, 142],
  "KOL-sağ": [530, 142],
  KOL: [458, 142],
  SB: [671, 171],
  "SB-üst": [671, 142],
  "SB-alt": [671, 200],
  SLB: [179, 306],
  "SLB-üst": [179, 272],
  "SLB-alt": [179, 340],
  SHP: [425, 223],
  "YB-sol": [390, 332],
  "YB-orta": [444, 332],
  "YB-sağ": [498, 332],
  YB: [444, 332],
  SND: [656, 310],
  B1: [295, 223],
  B2: [575, 272],
  "Ç-İÇ": [145, 206],
  "Ç-BAH": [592, 375],
}

const FALLBACK_COLORS = [
  "#c84b31",
  "#28597a",
  "#8e44ad",
  "#d97706",
  "#1f7a5c",
  "#475569",
  "#be185d",
  "#0284c7",
]

function normKey(s: string): string {
  return s.trim().normalize("NFC")
}

function makeInitials(name: string): string {
  const clean = name.trim()
  if (!clean) return "?"
  const parts = clean.split(/\s+/)
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toLocaleUpperCase("tr-TR")
  }
  return clean.slice(0, 2).toLocaleUpperCase("tr-TR")
}

function parsePlacement(raw: RawPlacement): ActorState | null {
  if (typeof raw === "string") {
    const trimmed = raw.trim()
    if (!trimmed) return null
    const commaIdx = trimmed.indexOf(",")
    if (commaIdx === -1) {
      return { yer: normKey(trimmed) }
    }
    const yer = normKey(trimmed.slice(0, commaIdx))
    const durum = trimmed.slice(commaIdx + 1).trim()
    return durum ? { yer, durum } : { yer }
  }
  if (raw && typeof raw === "object" && raw.yer) {
    return {
      yer: normKey(raw.yer),
      durum: raw.durum?.trim() || undefined,
      not: raw.not?.trim() || undefined,
    }
  }
  return null
}

function isOffstageCode(code: string | undefined | null): boolean {
  if (!code) return true
  const upper = normKey(code).toLocaleUpperCase("tr-TR")
  return upper === "YOK" || upper === "DIŞARI" || upper === "DISARI" || upper === "SAHNE DIŞI"
}

function computeSteps(scene: RawScene): ComputedStep[] {
  const rawSteps: RawStep[] =
    scene.adimlar && scene.adimlar.length > 0
      ? scene.adimlar
      : [{ baslik: "Dizilim", yerlesim: scene.yerlesim ?? {} }]

  const computed: ComputedStep[] = []
  let prevPlacements = new Map<string, ActorState>()

  rawSteps.forEach((step, idx) => {
    const nextPlacements = new Map<string, ActorState>()
    if (idx > 0 && !step.tamYerlesim) {
      prevPlacements.forEach((val, key) => {
        nextPlacements.set(key, { ...val })
      })
    }

    const transitions: ComputedTransition[] = []

    if (step.yerlesim) {
      for (const [rawChar, rawPlace] of Object.entries(step.yerlesim)) {
        const charName = normKey(rawChar)
        const parsed = parsePlacement(rawPlace)
        if (!parsed || isOffstageCode(parsed.yer)) {
          nextPlacements.delete(charName)
          continue
        }
        const prev = prevPlacements.get(charName)
        if (idx > 0 && prev && prev.yer !== parsed.yer) {
          transitions.push({
            karakter: charName,
            kaynak: prev.yer,
            hedef: parsed.yer,
            durum: parsed.durum,
            not: parsed.not,
          })
        }
        nextPlacements.set(charName, parsed)
      }
    }

    if (step.hareketler && Array.isArray(step.hareketler)) {
      for (const mov of step.hareketler) {
        if (!mov || !mov.karakter) continue
        const charName = normKey(mov.karakter)
        const targetRaw = mov.hedef ?? mov.yer
        const prev = nextPlacements.get(charName) ?? prevPlacements.get(charName)

        if (isOffstageCode(targetRaw)) {
          nextPlacements.delete(charName)
          continue
        }

        const hedef = normKey(targetRaw!)
        const kaynak = mov.kaynak ? normKey(mov.kaynak) : prev?.yer
        const durum = mov.durum?.trim() || prev?.durum
        const not = mov.not?.trim() || undefined

        if (idx > 0 || mov.kaynak) {
          transitions.push({
            karakter: charName,
            kaynak,
            hedef,
            durum: mov.durum?.trim() || undefined,
            not,
          })
        }

        nextPlacements.set(charName, {
          yer: hedef,
          durum,
          not,
        })
      }
    }

    computed.push({
      baslik: step.baslik?.trim() || (idx === 0 ? "Açılış" : `${idx + 1}. Adım`),
      tetikleyici: step.tetikleyici?.trim() || undefined,
      not: step.not?.trim() || undefined,
      placements: nextPlacements,
      transitions,
    })

    prevPlacements = nextPlacements
  })

  return computed
}

function getSceneHeader(scene: RawScene, index: number): string {
  const etiket = scene.etiket?.trim()
  const baslik = scene.baslik?.trim() || `Sahne ${index + 1}`
  if (etiket) {
    return `${etiket} — ${baslik}`
  }
  return baslik
}

function buildWhatsAppText(scene: RawScene, index: number, steps: ComputedStep[]): string {
  const lines: string[] = []
  lines.push(`*${getSceneHeader(scene, index)}*`)

  if (steps.length > 0) {
    const first = steps[0]
    const startParts: string[] = []
    first.placements.forEach((state, charName) => {
      const details = [state.yer, state.durum, state.not].filter(Boolean).join(", ")
      startParts.push(`${charName} (${details})`)
    })
    if (startParts.length > 0) {
      lines.push(`Başlangıç: ${startParts.join(", ")}`)
    }
  }

  for (let i = 1; i < steps.length; i++) {
    const st = steps[i]
    const cue = st.tetikleyici || st.baslik
    if (st.transitions.length > 0) {
      const moveParts = st.transitions.map((tr) => {
        const pathStr = tr.kaynak ? `${tr.kaynak} → ${tr.hedef}` : `→ ${tr.hedef}`
        const paren = tr.not || tr.durum
        return paren ? `${tr.karakter} ${pathStr} (${paren})` : `${tr.karakter} ${pathStr}`
      })
      lines.push(`${i}. ${cue}: ${moveParts.join(", ")}`)
    } else if (st.not) {
      lines.push(`${i}. ${cue}: ${st.not}`)
    }
  }

  if (scene.not?.trim()) {
    lines.push(`Not: ${scene.not.trim()}`)
  }

  return lines.join("\n")
}

function createSvgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag)
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v))
  }
  return el
}

function resolveSpotCoords(
  pointDict: Record<string, [number, number]>,
  code: string,
): [number, number] {
  const key = normKey(code)
  if (pointDict[key]) return pointDict[key]
  const found = Object.entries(pointDict).find(
    ([k]) => k.toLocaleLowerCase("tr-TR") === key.toLocaleLowerCase("tr-TR"),
  )
  return found ? found[1] : [425, 265]
}

interface PositionedActor {
  x: number
  y: number
  labelAbove: boolean
}

function computeActorPositions(
  placements: Map<string, ActorState>,
  pointDict: Record<string, [number, number]>,
): Map<string, PositionedActor> {
  const groups = new Map<string, string[]>()
  placements.forEach((state, charName) => {
    const key = normKey(state.yer)
    const list = groups.get(key) ?? []
    list.push(charName)
    groups.set(key, list)
  })

  const result = new Map<string, PositionedActor>()
  groups.forEach((chars, spotKey) => {
    const [bx, by] = resolveSpotCoords(pointDict, spotKey)
    const n = chars.length
    if (n === 1) {
      result.set(chars[0], { x: bx, y: by, labelAbove: false })
      return
    }

    const insideWalls = bx > 155 && bx < 695 && by > 110 && by < 368
    if (n <= 3) {
      const spacing = n === 2 ? 32 : 29
      const halfSpan = ((n - 1) * spacing) / 2
      let centerX = bx
      if (insideWalls) {
        if (centerX - halfSpan < 160) centerX = 160 + halfSpan
        if (centerX + halfSpan > 690) centerX = 690 - halfSpan
      }
      chars.forEach((c, i) => {
        const offset = (i - (n - 1) / 2) * spacing
        result.set(c, {
          x: Math.round((centerX + offset) * 10) / 10,
          y: by,
          labelAbove: i % 2 === 1,
        })
      })
    } else {
      const cols = Math.ceil(n / 2)
      const spacingX = 30
      const spacingY = 28
      chars.forEach((c, i) => {
        const row = Math.floor(i / cols)
        const col = i % cols
        const rowCount = row === 0 ? cols : n - cols
        let x = bx + (col - (rowCount - 1) / 2) * spacingX
        const y = by + (row - 0.5) * spacingY
        if (insideWalls) {
          x = Math.max(158, Math.min(692, x))
        }
        result.set(c, {
          x: Math.round(x * 10) / 10,
          y: Math.round(y * 10) / 10,
          labelAbove: row === 0,
        })
      })
    }
  })

  return result
}

function buildStageBaseSvg(): {
  svg: SVGSVGElement
  sceneCaption: SVGTextElement
  stepCaption: SVGTextElement
  arrowsLayer: SVGGElement
  actorsLayer: SVGGElement
} {
  const svg = createSvgEl("svg", {
    viewBox: "0 0 800 460",
    class: "sahne-svg",
    role: "img",
    "aria-label": "Sahne yerleşim krokisi",
  })

  // Outer canvas background
  svg.appendChild(
    createSvgEl("rect", {
      x: 0,
      y: 0,
      width: 800,
      height: 460,
      rx: 14,
      class: "kroki-canvas-bg",
    }),
  )

  // Top header inside SVG (great for both screen context and downloaded PNG)
  const sceneCaption = createSvgEl("text", {
    x: 425,
    y: 38,
    "text-anchor": "middle",
    class: "kroki-header-title",
  })
  const stepCaption = createSvgEl("text", {
    x: 425,
    y: 62,
    "text-anchor": "middle",
    class: "kroki-header-sub",
  })
  svg.appendChild(sceneCaption)
  svg.appendChild(stepCaption)

  // Left & Right SEYİRCİ blocks
  const leftAud = createSvgEl("g", { class: "kroki-seyirci" })
  leftAud.appendChild(
    createSvgEl("rect", {
      x: 15,
      y: 105,
      width: 47,
      height: 275,
      rx: 8,
      class: "kroki-seyirci-rect",
    }),
  )
  const leftAudTxt = createSvgEl("text", {
    x: 38.5,
    y: 242.5,
    "text-anchor": "middle",
    "dominant-baseline": "central",
    transform: "rotate(-90 38.5 242.5)",
    class: "kroki-seyirci-text",
  })
  leftAudTxt.textContent = "S E Y İ R C İ"
  leftAud.appendChild(leftAudTxt)
  svg.appendChild(leftAud)

  const rightAud = createSvgEl("g", { class: "kroki-seyirci" })
  rightAud.appendChild(
    createSvgEl("rect", {
      x: 738,
      y: 105,
      width: 47,
      height: 275,
      rx: 8,
      class: "kroki-seyirci-rect",
    }),
  )
  const rightAudTxt = createSvgEl("text", {
    x: 761.5,
    y: 242.5,
    "text-anchor": "middle",
    "dominant-baseline": "central",
    transform: "rotate(90 761.5 242.5)",
    class: "kroki-seyirci-text",
  })
  rightAudTxt.textContent = "S E Y İ R C İ"
  rightAud.appendChild(rightAudTxt)
  svg.appendChild(rightAud)

  // Stage Floor
  svg.appendChild(
    createSvgEl("rect", {
      x: 140,
      y: 105,
      width: 570,
      height: 275,
      class: "kroki-stage-floor",
    }),
  )

  // Stage Walls (with openings for Ç-İÇ on left wall and Ç-BAH on bottom wall)
  svg.appendChild(
    createSvgEl("path", {
      d: "M 140 177 L 140 105 L 710 105 L 710 380 L 624 380",
      fill: "none",
      class: "kroki-wall",
    }),
  )
  svg.appendChild(
    createSvgEl("path", {
      d: "M 560 380 L 140 380 L 140 232",
      fill: "none",
      class: "kroki-wall",
    }),
  )

  // Furniture group
  const furn = createSvgEl("g", { class: "kroki-furniture" })

  // Stool + BAR
  furn.appendChild(
    createSvgEl("circle", {
      cx: 166,
      cy: 132,
      r: 13.5,
      class: "kroki-wood-light",
    }),
  )
  furn.appendChild(
    createSvgEl("rect", {
      x: 195,
      y: 114,
      width: 46,
      height: 36,
      rx: 4,
      class: "kroki-wood-light",
    }),
  )
  const barTxt = createSvgEl("text", {
    x: 218,
    y: 133,
    "text-anchor": "middle",
    "dominant-baseline": "central",
    class: "kroki-furn-text-dark",
  })
  barTxt.textContent = "BAR"
  furn.appendChild(barTxt)

  // KOL (top long sofa)
  furn.appendChild(
    createSvgEl("rect", {
      x: 338,
      y: 113,
      width: 240,
      height: 50,
      rx: 9,
      class: "kroki-sofa-main",
    }),
  )
  furn.appendChild(
    createSvgEl("rect", {
      x: 339,
      y: 113,
      width: 238,
      height: 12,
      rx: 6,
      class: "kroki-sofa-back",
    }),
  )
  const kolTxt = createSvgEl("text", {
    x: 458,
    y: 144,
    "text-anchor": "middle",
    "dominant-baseline": "central",
    class: "kroki-furn-text-light",
  })
  kolTxt.textContent = "KOL"
  furn.appendChild(kolTxt)

  // SB (top-right vertical bench)
  furn.appendChild(
    createSvgEl("rect", {
      x: 646,
      y: 112,
      width: 58,
      height: 118,
      rx: 5,
      class: "kroki-wood-light",
    }),
  )
  furn.appendChild(
    createSvgEl("rect", {
      x: 695,
      y: 113,
      width: 9,
      height: 116,
      rx: 3,
      class: "kroki-wood-back",
    }),
  )
  const sbTxt = createSvgEl("text", {
    x: 671,
    y: 171,
    "text-anchor": "middle",
    "dominant-baseline": "central",
    class: "kroki-furn-text-dark",
  })
  sbTxt.textContent = "SB"
  furn.appendChild(sbTxt)

  // SLB (bottom-left vertical bench)
  furn.appendChild(
    createSvgEl("rect", {
      x: 145,
      y: 238,
      width: 60,
      height: 136,
      rx: 5,
      class: "kroki-wood-light",
    }),
  )
  furn.appendChild(
    createSvgEl("rect", {
      x: 145,
      y: 239,
      width: 9,
      height: 134,
      rx: 3,
      class: "kroki-wood-back",
    }),
  )
  const slbTxt = createSvgEl("text", {
    x: 179,
    y: 306,
    "text-anchor": "middle",
    "dominant-baseline": "central",
    class: "kroki-furn-text-dark",
  })
  slbTxt.textContent = "SLB"
  furn.appendChild(slbTxt)

  // SHP (center coffee table)
  furn.appendChild(
    createSvgEl("rect", {
      x: 403,
      y: 205,
      width: 44,
      height: 36,
      rx: 4,
      class: "kroki-wood-light",
    }),
  )
  const shpTxt = createSvgEl("text", {
    x: 425,
    y: 223,
    "text-anchor": "middle",
    "dominant-baseline": "central",
    class: "kroki-furn-text-dark kroki-furn-text-sm",
  })
  shpTxt.textContent = "SHP"
  furn.appendChild(shpTxt)

  // YB (bottom-center green bench)
  furn.appendChild(
    createSvgEl("rect", {
      x: 350,
      y: 310,
      width: 188,
      height: 46,
      rx: 6,
      class: "kroki-yb-main",
    }),
  )
  furn.appendChild(
    createSvgEl("rect", {
      x: 351,
      y: 346,
      width: 186,
      height: 10,
      rx: 4,
      class: "kroki-yb-back",
    }),
  )
  const ybTxt = createSvgEl("text", {
    x: 444,
    y: 330,
    "text-anchor": "middle",
    "dominant-baseline": "central",
    class: "kroki-furn-text-light",
  })
  ybTxt.textContent = "YB"
  furn.appendChild(ybTxt)

  // SND (bottom-right angled chair)
  const sndGroup = createSvgEl("g", {
    transform: "translate(656 310) rotate(-28)",
  })
  sndGroup.appendChild(
    createSvgEl("rect", {
      x: -22,
      y: -19,
      width: 44,
      height: 38,
      rx: 5,
      class: "kroki-sofa-main",
    }),
  )
  sndGroup.appendChild(
    createSvgEl("rect", {
      x: -21,
      y: 11,
      width: 42,
      height: 8,
      rx: 3,
      class: "kroki-sofa-back",
    }),
  )
  furn.appendChild(sndGroup)
  const sndTxt = createSvgEl("text", {
    x: 656,
    y: 309,
    "text-anchor": "middle",
    "dominant-baseline": "central",
    class: "kroki-furn-text-light kroki-furn-text-sm",
  })
  sndTxt.textContent = "SND"
  furn.appendChild(sndTxt)

  // B1 and B2 open area dashed zones
  for (const [label, cx, cy] of [
    ["B1", 295, 223],
    ["B2", 575, 272],
  ] as const) {
    furn.appendChild(
      createSvgEl("circle", {
        cx,
        cy,
        r: 20,
        class: "kroki-zone-circle",
      }),
    )
    const zTxt = createSvgEl("text", {
      x: cx,
      y: cy,
      "text-anchor": "middle",
      "dominant-baseline": "central",
      class: "kroki-zone-text",
    })
    zTxt.textContent = label
    furn.appendChild(zTxt)
  }

  // Exit arrows: Ç-İÇ & Ç-BAH
  const exits = createSvgEl("g", { class: "kroki-exits" })
  exits.appendChild(
    createSvgEl("path", {
      d: "M 193 206 L 114 206 Q 92 206 92 228 L 92 375",
      fill: "none",
      class: "kroki-exit-line",
    }),
  )
  exits.appendChild(
    createSvgEl("polygon", {
      points: "83,372 101,372 92,395",
      class: "kroki-exit-head",
    }),
  )
  const cicTxt = createSvgEl("text", {
    x: 104,
    y: 190,
    "text-anchor": "middle",
    class: "kroki-exit-text",
  })
  cicTxt.textContent = "Ç-İÇ"
  exits.appendChild(cicTxt)

  exits.appendChild(
    createSvgEl("path", {
      d: "M 592 364 L 592 403",
      fill: "none",
      class: "kroki-exit-line",
    }),
  )
  exits.appendChild(
    createSvgEl("polygon", {
      points: "583,400 601,400 592,423",
      class: "kroki-exit-head",
    }),
  )
  const cbahTxt = createSvgEl("text", {
    x: 592,
    y: 443,
    "text-anchor": "middle",
    class: "kroki-exit-text",
  })
  cbahTxt.textContent = "Ç-BAH"
  exits.appendChild(cbahTxt)

  svg.appendChild(furn)
  svg.appendChild(exits)

  const arrowsLayer = createSvgEl("g", { class: "kroki-arrows-layer" })
  const actorsLayer = createSvgEl("g", { class: "kroki-actors-layer" })
  svg.appendChild(arrowsLayer)
  svg.appendChild(actorsLayer)

  return { svg, sceneCaption, stepCaption, arrowsLayer, actorsLayer }
}

function drawCurvedMovementArrow(
  container: SVGGElement,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  charName: string,
  dimmed: boolean,
  curveIndex: number,
) {
  const dx = x2 - x1
  const dy = y2 - y1
  const dist = Math.hypot(dx, dy)
  if (dist < 8) return

  const g = createSvgEl("g", {
    class: dimmed ? "kroki-move-arrow is-dimmed" : "kroki-move-arrow",
    "data-char": charName,
  })

  // Origin ghost ring
  g.appendChild(
    createSvgEl("circle", {
      cx: x1,
      cy: y1,
      r: 10,
      fill: "none",
      stroke: color,
      "stroke-width": 2,
      "stroke-dasharray": "3 3",
      opacity: "0.7",
    }),
  )

  const ux = dx / dist
  const uy = dy / dist
  const nx = -uy
  const ny = ux

  // Subtle perpendicular arc so arrows remain legible
  const bendDir = curveIndex % 2 === 0 ? 1 : -1
  const bendMag = Math.min(24, dist * 0.14) * bendDir
  const mx = (x1 + x2) / 2 + nx * bendMag
  const my = (y1 + y2) / 2 + ny * bendMag

  const startTrim = Math.min(13, dist * 0.22)
  const endTrim = Math.min(22, dist * 0.32)

  // Start tangent from P1 -> M
  const sDx = mx - x1
  const sDy = my - y1
  const sLen = Math.hypot(sDx, sDy) || 1
  const sx = x1 + (sDx / sLen) * startTrim
  const sy = y1 + (sDy / sLen) * startTrim

  // End tangent from M -> P2
  const eDx = x2 - mx
  const eDy = y2 - my
  const eLen = Math.hypot(eDx, eDy) || 1
  const exUx = eDx / eLen
  const exUy = eDy / eLen
  const tipX = x2 - exUx * (endTrim - 4)
  const tipY = y2 - exUy * (endTrim - 4)
  const lineEndX = x2 - exUx * (endTrim + 4)
  const lineEndY = y2 - exUy * (endTrim + 4)

  g.appendChild(
    createSvgEl("path", {
      d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${lineEndX.toFixed(1)} ${lineEndY.toFixed(1)}`,
      fill: "none",
      stroke: color,
      "stroke-width": 2.75,
      "stroke-dasharray": "7 5",
      "stroke-linecap": "round",
    }),
  )

  // Explicit polygon arrowhead (avoids Safari SVG marker serialization quirks in PNG generation)
  const headLen = 10
  const headHalfW = 5.2
  const baseX = tipX - exUx * headLen
  const baseY = tipY - exUy * headLen
  const pLeftX = baseX - exUy * headHalfW
  const pLeftY = baseY + exUx * headHalfW
  const pRightX = baseX + exUy * headHalfW
  const pRightY = baseY - exUx * headHalfW

  g.appendChild(
    createSvgEl("polygon", {
      points: `${tipX.toFixed(1)},${tipY.toFixed(1)} ${pLeftX.toFixed(1)},${pLeftY.toFixed(1)} ${pRightX.toFixed(1)},${pRightY.toFixed(1)}`,
      fill: color,
    }),
  )

  container.appendChild(g)
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fall back to textarea copy below
    }
  }
  try {
    const ta = document.createElement("textarea")
    ta.value = text
    ta.setAttribute("readonly", "true")
    ta.style.position = "fixed"
    ta.style.top = "-9999px"
    ta.style.opacity = "0"
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand("copy")
    ta.remove()
    return ok
  } catch {
    return false
  }
}

function buildStandaloneSvgCss(isDark: boolean): string {
  const palette = isDark
    ? {
        canvasBg: "#1c1c20",
        floorBg: "#25252b",
        wall: "#e4e4e7",
        title: "#f4f4f5",
        sub: "#a1a1aa",
        audFill: "#2f2c3d",
        audStroke: "#524c69",
        audText: "#c7c1de",
        woodLight: "#c8b294",
        woodStroke: "#6b573d",
        woodBack: "#7e684b",
        sofaMain: "#a87d59",
        sofaBack: "#5e422d",
        ybMain: "#4e9452",
        ybBack: "#265929",
        furnDark: "#2b2116",
        furnLight: "#ffffff",
        zoneFill: "#2e323b",
        zoneStroke: "#7c8798",
        zoneText: "#cbd5e1",
        exitColor: "#ef6c3e",
        actorRing: "#1c1c20",
        labelBg: "#18181be6",
        labelFg: "#f4f4f5",
      }
    : {
        canvasBg: "#fafaf7",
        floorBg: "#ffffff",
        wall: "#2d2d2d",
        title: "#2b2b2b",
        sub: "#57534e",
        audFill: "#e8e4f3",
        audStroke: "#b7b1ca",
        audText: "#5b5675",
        woodLight: "#d8c3a5",
        woodStroke: "#786246",
        woodBack: "#8c7656",
        sofaMain: "#b58963",
        sofaBack: "#6b4c35",
        ybMain: "#63ab63",
        ybBack: "#2e6b2e",
        furnDark: "#2e2419",
        furnLight: "#ffffff",
        zoneFill: "#f3f5f7",
        zoneStroke: "#9aa6b2",
        zoneText: "#475569",
        exitColor: "#d94e1f",
        actorRing: "#ffffff",
        labelBg: "#ffffffeb",
        labelFg: "#1f2937",
      }

  return `
    svg { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
    .kroki-canvas-bg { fill: ${palette.canvasBg}; }
    .kroki-header-title { fill: ${palette.title}; font-size: 16px; font-weight: 700; }
    .kroki-header-sub { fill: ${palette.sub}; font-size: 12.5px; font-weight: 500; }
    .kroki-seyirci-rect { fill: ${palette.audFill}; stroke: ${palette.audStroke}; stroke-width: 1.6px; }
    .kroki-seyirci-text { fill: ${palette.audText}; font-size: 11.5px; font-weight: 700; letter-spacing: 1.5px; }
    .kroki-stage-floor { fill: ${palette.floorBg}; }
    .kroki-wall { stroke: ${palette.wall}; stroke-width: 4px; stroke-linecap: square; stroke-linejoin: miter; }
    .kroki-wood-light { fill: ${palette.woodLight}; stroke: ${palette.woodStroke}; stroke-width: 1.8px; }
    .kroki-wood-back { fill: ${palette.woodBack}; }
    .kroki-sofa-main { fill: ${palette.sofaMain}; stroke: ${palette.sofaBack}; stroke-width: 1.8px; }
    .kroki-sofa-back { fill: ${palette.sofaBack}; }
    .kroki-yb-main { fill: ${palette.ybMain}; stroke: ${palette.ybBack}; stroke-width: 1.8px; }
    .kroki-yb-back { fill: ${palette.ybBack}; }
    .kroki-furn-text-dark { fill: ${palette.furnDark}; font-size: 12.5px; font-weight: 700; }
    .kroki-furn-text-light { fill: ${palette.furnLight}; font-size: 13.5px; font-weight: 700; }
    .kroki-furn-text-sm { font-size: 11px; }
    .kroki-zone-circle { fill: ${palette.zoneFill}; stroke: ${palette.zoneStroke}; stroke-width: 1.6px; stroke-dasharray: 4 3; }
    .kroki-zone-text { fill: ${palette.zoneText}; font-size: 12px; font-weight: 700; }
    .kroki-exit-line { stroke: ${palette.exitColor}; stroke-width: 3.5px; stroke-linecap: round; stroke-linejoin: round; }
    .kroki-exit-head { fill: ${palette.exitColor}; }
    .kroki-exit-text { fill: ${palette.exitColor}; font-size: 12.5px; font-weight: 800; }
    .kroki-actor-circle { stroke: ${palette.actorRing}; stroke-width: 2.5px; }
    .kroki-actor-initials { fill: #ffffff; font-size: 11px; font-weight: 800; }
    .kroki-actor-name { fill: ${palette.labelFg}; stroke: ${palette.labelBg}; stroke-width: 4px; paint-order: stroke; stroke-linejoin: round; font-size: 11.5px; font-weight: 700; }
    .is-dimmed { opacity: 0.25; }
  `
}

async function downloadStageAsPng(svgEl: SVGSVGElement, filename: string): Promise<void> {
  const isDark = document.documentElement.getAttribute("saved-theme") === "dark"
  const clone = svgEl.cloneNode(true) as SVGSVGElement
  clone.setAttribute("xmlns", SVG_NS)
  clone.setAttribute("width", "1600")
  clone.setAttribute("height", "920")

  const styleEl = createSvgEl("style")
  styleEl.textContent = buildStandaloneSvgCss(isDark)
  clone.insertBefore(styleEl, clone.firstChild)

  // Bake SVG transform attributes and remove hidden nodes so Safari/Chrome Canvas renders 1:1
  const actorNodes = clone.querySelectorAll<SVGGElement>(".kroki-actor-node")
  actorNodes.forEach((node) => {
    if (node.classList.contains("is-hidden")) {
      node.remove()
      return
    }
    const x = node.getAttribute("data-x") ?? "0"
    const y = node.getAttribute("data-y") ?? "0"
    node.setAttribute("transform", `translate(${x}, ${y})`)
    node.removeAttribute("style")
    if (node.classList.contains("is-dimmed")) {
      node.setAttribute("opacity", "0.25")
    }
  })

  const arrowNodes = clone.querySelectorAll<SVGGElement>(".kroki-move-arrow")
  arrowNodes.forEach((node) => {
    if (node.classList.contains("is-dimmed")) {
      node.setAttribute("opacity", "0.25")
    }
  })

  const serialized = new XMLSerializer().serializeToString(clone)
  const svgUrl = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(serialized)

  const img = new Image()
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = (e) => reject(e)
    img.src = svgUrl
  })

  const canvas = document.createElement("canvas")
  canvas.width = 1600
  canvas.height = 920
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Canvas desteklenmiyor")
  ctx.drawImage(img, 0, 0, 1600, 920)

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"))
  if (!blob) throw new Error("PNG oluşturulamadı")

  const dlUrl = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = dlUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(dlUrl), 2500)
}

function slugifyFilePart(s: string): string {
  return (
    s
      .toLocaleLowerCase("tr-TR")
      .replace(/ğ/g, "g")
      .replace(/ü/g, "u")
      .replace(/ş/g, "s")
      .replace(/ı/g, "i")
      .replace(/ö/g, "o")
      .replace(/ç/g, "c")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "sahne"
  )
}

async function initSahnelerApp() {
  const root = document.getElementById("sahneler-app")
  if (!root) return

  const abortCtrl = new AbortController()
  window.addCleanup(() => abortCtrl.abort())

  const basePath = document.body?.dataset?.basepath ?? ""
  const relJson = root.dataset.jsonPath ?? "/sahneler/index.json"
  const candidateUrls = [
    `${basePath}${relJson.startsWith("/") ? relJson : "/" + relJson}`,
    `${basePath}/sahneler/sahneler.json`,
  ]

  let fetchedData: SahnelerData | null = null
  let lastFetchErr: unknown = null
  for (const url of candidateUrls) {
    try {
      const res = await fetch(url, {
        cache: "no-cache",
        signal: abortCtrl.signal,
      })
      if (res.ok) {
        fetchedData = (await res.json()) as SahnelerData
        break
      }
      lastFetchErr = new Error(`HTTP ${res.status}`)
    } catch (err) {
      if (abortCtrl.signal.aborted) return
      lastFetchErr = err
    }
  }

  if (!fetchedData) {
    if (abortCtrl.signal.aborted) return
    root.innerHTML = ""
    const errBox = document.createElement("div")
    errBox.className = "sahneler-error"
    errBox.textContent = `sahneler.json okunamadı (${lastFetchErr instanceof Error ? lastFetchErr.message : String(lastFetchErr)}). JSON yazımını kontrol edin.`
    root.appendChild(errBox)
    return
  }
  const data: SahnelerData = fetchedData

  if (abortCtrl.signal.aborted) return
  if (!data.sahneler || !Array.isArray(data.sahneler) || data.sahneler.length === 0) {
    root.innerHTML = ""
    const emptyBox = document.createElement("div")
    emptyBox.className = "sahneler-error"
    emptyBox.textContent = "Henüz tanımlı sahne bulunmuyor."
    root.appendChild(emptyBox)
    return
  }

  const pointDict: Record<string, [number, number]> = { ...FIXED_POINTS }
  if (data.noktalar && typeof data.noktalar === "object") {
    for (const [k, coords] of Object.entries(data.noktalar)) {
      if (Array.isArray(coords) && coords.length === 2) {
        pointDict[normKey(k)] = [Number(coords[0]), Number(coords[1])]
      }
    }
  }

  const charColorMap = new Map<string, { kisa: string; renk: string }>()
  let colorCursor = 0
  if (data.karakterler && typeof data.karakterler === "object") {
    for (const [rawName, def] of Object.entries(data.karakterler)) {
      const name = normKey(rawName)
      const fallback = FALLBACK_COLORS[colorCursor++ % FALLBACK_COLORS.length]
      charColorMap.set(name, {
        kisa: def?.kisa?.trim() || makeInitials(name),
        renk: def?.renk?.trim() || fallback,
      })
    }
  }

  function getCharMeta(name: string): { kisa: string; renk: string } {
    const key = normKey(name)
    const existing = charColorMap.get(key)
    if (existing) return existing
    const meta = {
      kisa: makeInitials(key),
      renk: FALLBACK_COLORS[colorCursor++ % FALLBACK_COLORS.length],
    }
    charColorMap.set(key, meta)
    return meta
  }

  const allComputedSteps = data.sahneler.map((sc) => computeSteps(sc))

  // Restore scene selection from URL ?sahne=... if present
  const params = new URLSearchParams(window.location.search)
  const initialParam = params.get("sahne")
  let currentSceneIdx = 0
  if (initialParam) {
    const byId = data.sahneler.findIndex(
      (s, i) => (s.id && s.id === initialParam) || String(i + 1) === initialParam,
    )
    if (byId >= 0) currentSceneIdx = byId
  }
  let currentStepIdx = 0
  let activeFilterChar: string | null = null

  // Build UI Layout
  root.innerHTML = ""

  // 1. Top Scene Selector Bar
  const topBar = document.createElement("div")
  topBar.className = "sahneler-topbar"

  const prevSceneBtn = document.createElement("button")
  prevSceneBtn.type = "button"
  prevSceneBtn.className = "sahneler-nav-btn"
  prevSceneBtn.setAttribute("aria-label", "Önceki sahne")
  prevSceneBtn.textContent = "‹"

  const selectWrap = document.createElement("div")
  selectWrap.className = "sahneler-select-wrap"

  const sceneSelect = document.createElement("select")
  sceneSelect.className = "sahneler-select"
  sceneSelect.setAttribute("aria-label", "Sahne seç")
  data.sahneler.forEach((sc, idx) => {
    const opt = document.createElement("option")
    opt.value = String(idx)
    opt.textContent = getSceneHeader(sc, idx)
    sceneSelect.appendChild(opt)
  })
  selectWrap.appendChild(sceneSelect)

  const nextSceneBtn = document.createElement("button")
  nextSceneBtn.type = "button"
  nextSceneBtn.className = "sahneler-nav-btn"
  nextSceneBtn.setAttribute("aria-label", "Sonraki sahne")
  nextSceneBtn.textContent = "›"

  topBar.append(prevSceneBtn, selectWrap, nextSceneBtn)
  root.appendChild(topBar)

  // 2. Character Filter Pills Bar (above kroki for quick thumb reach)
  const filterBar = document.createElement("div")
  filterBar.className = "sahneler-char-pills"
  filterBar.setAttribute("role", "toolbar")
  filterBar.setAttribute("aria-label", "Karakter filtresi")
  root.appendChild(filterBar)

  // 3. Stage SVG Container
  const stageCard = document.createElement("div")
  stageCard.className = "sahneler-stage-card"
  const { svg, sceneCaption, stepCaption, arrowsLayer, actorsLayer } = buildStageBaseSvg()
  stageCard.appendChild(svg)
  root.appendChild(stageCard)

  // 4. Step / Action Buttons (immediately below kroki, hidden when single step)
  const stepsBar = document.createElement("div")
  stepsBar.className = "sahneler-steps-bar"
  root.appendChild(stepsBar)

  // 5. Share Buttons (WhatsApp Copy & PNG Download)
  const shareBar = document.createElement("div")
  shareBar.className = "sahneler-share-bar"

  const waBtn = document.createElement("button")
  waBtn.type = "button"
  waBtn.className = "sahneler-share-btn sahneler-wa-btn"
  waBtn.innerHTML = `<span class="sahneler-btn-icon" aria-hidden="true">📋</span><span class="sahneler-btn-label">WhatsApp Metni Kopyala</span>`

  const pngBtn = document.createElement("button")
  pngBtn.type = "button"
  pngBtn.className = "sahneler-share-btn sahneler-png-btn"
  pngBtn.innerHTML = `<span class="sahneler-btn-icon" aria-hidden="true">🖼️</span><span class="sahneler-btn-label">Görseli İndir (PNG)</span>`

  shareBar.append(waBtn, pngBtn)
  root.appendChild(shareBar)

  // 6. Bottom Text Area (Scene Note + Current Step Actions / Placements)
  const detailsBox = document.createElement("div")
  detailsBox.className = "sahneler-details"
  root.appendChild(detailsBox)

  // Persistent map of SVG actor nodes so CSS transform transitions glide smoothly!
  const actorDomNodes = new Map<
    string,
    { g: SVGGElement; nameText: SVGTextElement; circle: SVGCircleElement }
  >()

  function ensureActorNode(charName: string) {
    let entry = actorDomNodes.get(charName)
    if (entry) return entry

    const meta = getCharMeta(charName)
    const g = createSvgEl("g", {
      class: "kroki-actor-node is-hidden",
      "data-char": charName,
    })

    const focusRing = createSvgEl("circle", {
      cx: 0,
      cy: 0,
      r: 20,
      fill: "none",
      stroke: meta.renk,
      "stroke-width": 2,
      class: "kroki-actor-focus",
    })

    const circle = createSvgEl("circle", {
      cx: 0,
      cy: 0,
      r: 15.5,
      fill: meta.renk,
      class: "kroki-actor-circle",
    })

    const initials = createSvgEl("text", {
      x: 0,
      y: 0.5,
      "text-anchor": "middle",
      "dominant-baseline": "central",
      class: "kroki-actor-initials",
    })
    initials.textContent = meta.kisa

    const nameText = createSvgEl("text", {
      x: 0,
      y: 26,
      "text-anchor": "middle",
      class: "kroki-actor-name",
    })
    nameText.textContent = charName

    g.append(focusRing, circle, initials, nameText)
    g.addEventListener(
      "click",
      () => {
        activeFilterChar = activeFilterChar === charName ? null : charName
        applyFilterHighlight()
        renderDetails()
      },
      { signal: abortCtrl.signal },
    )

    actorsLayer.appendChild(g)
    entry = { g, nameText, circle }
    actorDomNodes.set(charName, entry)
    return entry
  }

  function getSceneCharacters(steps: ComputedStep[]): string[] {
    const seen = new Set<string>()
    for (const st of steps) {
      st.placements.forEach((_v, k) => seen.add(k))
      st.transitions.forEach((t) => seen.add(t.karakter))
    }
    return [...seen]
  }

  function applyFilterHighlight() {
    // Pills
    filterBar.querySelectorAll<HTMLButtonElement>(".sahneler-pill").forEach((pill) => {
      const c = pill.dataset.char ?? ""
      const isSelected = activeFilterChar === c
      const isDimmed = activeFilterChar !== null && !isSelected
      pill.classList.toggle("is-active", isSelected)
      pill.classList.toggle("is-dimmed", isDimmed)
      pill.setAttribute("aria-pressed", isSelected ? "true" : "false")
    })

    // Actor SVG nodes
    actorDomNodes.forEach(({ g }, charName) => {
      const isSelected = activeFilterChar === charName
      const isDimmed = activeFilterChar !== null && !isSelected
      g.classList.toggle("is-selected", isSelected)
      g.classList.toggle("is-dimmed", isDimmed)
    })

    // Arrow SVG nodes
    arrowsLayer.querySelectorAll<SVGGElement>(".kroki-move-arrow").forEach((arr) => {
      const c = arr.getAttribute("data-char")
      const isDimmed = activeFilterChar !== null && c !== activeFilterChar
      arr.classList.toggle("is-dimmed", isDimmed)
    })
  }

  function renderFilterPills(sceneChars: string[]) {
    filterBar.innerHTML = ""
    if (activeFilterChar && !sceneChars.includes(activeFilterChar)) {
      activeFilterChar = null
    }
    sceneChars.forEach((charName) => {
      const meta = getCharMeta(charName)
      const btn = document.createElement("button")
      btn.type = "button"
      btn.className = "sahneler-pill"
      btn.dataset.char = charName
      btn.setAttribute("aria-pressed", activeFilterChar === charName ? "true" : "false")

      const dot = document.createElement("span")
      dot.className = "sahneler-pill-dot"
      dot.style.backgroundColor = meta.renk

      const lbl = document.createElement("span")
      lbl.textContent = charName

      btn.append(dot, lbl)
      btn.addEventListener(
        "click",
        () => {
          activeFilterChar = activeFilterChar === charName ? null : charName
          applyFilterHighlight()
          renderDetails()
        },
        { signal: abortCtrl.signal },
      )
      filterBar.appendChild(btn)
    })
  }

  function renderStepButtons(steps: ComputedStep[]) {
    stepsBar.innerHTML = ""
    if (steps.length <= 1) {
      stepsBar.hidden = true
      return
    }
    stepsBar.hidden = false
    steps.forEach((st, idx) => {
      const btn = document.createElement("button")
      btn.type = "button"
      btn.className = idx === currentStepIdx ? "sahneler-step-btn is-active" : "sahneler-step-btn"
      btn.textContent = `${idx + 1}. ${st.baslik}`
      btn.setAttribute("aria-pressed", idx === currentStepIdx ? "true" : "false")
      btn.addEventListener(
        "click",
        () => {
          if (currentStepIdx === idx) return
          currentStepIdx = idx
          renderStepState(true)
        },
        { signal: abortCtrl.signal },
      )
      stepsBar.appendChild(btn)
    })
  }

  function renderDetails() {
    const scene = data.sahneler[currentSceneIdx]
    const steps = allComputedSteps[currentSceneIdx]
    const step = steps[currentStepIdx]
    detailsBox.innerHTML = ""

    // General scene note
    if (scene.not?.trim()) {
      const noteCard = document.createElement("div")
      noteCard.className = "sahneler-note-card"
      const noteTitle = document.createElement("div")
      noteTitle.className = "sahneler-card-label"
      noteTitle.textContent = "Sahne Notu"
      const noteBody = document.createElement("p")
      noteBody.className = "sahneler-note-text"
      noteBody.textContent = scene.not.trim()
      noteCard.append(noteTitle, noteBody)
      detailsBox.appendChild(noteCard)
    }

    // Current step actions & placements
    const actionCard = document.createElement("div")
    actionCard.className = "sahneler-action-card"

    const actionHeader = document.createElement("div")
    actionHeader.className = "sahneler-card-label"
    if (steps.length <= 1) {
      actionHeader.textContent = "Sahne Yerleşimi"
    } else {
      const cuePart = step.tetikleyici ? ` — ${step.tetikleyici}` : ""
      actionHeader.textContent = `${currentStepIdx + 1}. ${step.baslik}${cuePart}`
    }
    actionCard.appendChild(actionHeader)

    if (step.not) {
      const stepNote = document.createElement("p")
      stepNote.className = "sahneler-step-note"
      stepNote.textContent = step.not
      actionCard.appendChild(stepNote)
    }

    if (step.transitions.length > 0) {
      const moveList = document.createElement("ul")
      moveList.className = "sahneler-action-list"
      step.transitions.forEach((tr) => {
        const meta = getCharMeta(tr.karakter)
        const li = document.createElement("li")
        li.className =
          activeFilterChar && activeFilterChar !== tr.karakter
            ? "sahneler-action-item is-dimmed"
            : "sahneler-action-item"

        const dot = document.createElement("span")
        dot.className = "sahneler-inline-dot"
        dot.style.backgroundColor = meta.renk

        const strong = document.createElement("strong")
        strong.textContent = tr.karakter + ": "

        const route = document.createElement("span")
        route.className = "sahneler-route"
        route.textContent = tr.kaynak ? `${tr.kaynak} → ${tr.hedef}` : `→ ${tr.hedef}`

        li.append(dot, strong, route)

        const extraParts = [tr.not, tr.durum].filter(Boolean)
        if (extraParts.length > 0) {
          const extra = document.createElement("span")
          extra.className = "sahneler-action-extra"
          extra.textContent = ` (${extraParts.join(", ")})`
          li.appendChild(extra)
        }
        moveList.appendChild(li)
      })
      actionCard.appendChild(moveList)
    }

    // Current placements summary list
    if (step.placements.size > 0) {
      if (step.transitions.length > 0) {
        const subLbl = document.createElement("div")
        subLbl.className = "sahneler-sub-label"
        subLbl.textContent = "Bu adımdaki konumlar"
        actionCard.appendChild(subLbl)
      }

      const placeList = document.createElement("ul")
      placeList.className =
        step.transitions.length > 0
          ? "sahneler-placement-list is-compact"
          : "sahneler-placement-list"

      step.placements.forEach((st, charName) => {
        const meta = getCharMeta(charName)
        const li = document.createElement("li")
        li.className =
          activeFilterChar && activeFilterChar !== charName
            ? "sahneler-placement-item is-dimmed"
            : "sahneler-placement-item"

        const dot = document.createElement("span")
        dot.className = "sahneler-inline-dot"
        dot.style.backgroundColor = meta.renk

        const nameEl = document.createElement("strong")
        nameEl.textContent = charName

        const spotEl = document.createElement("span")
        const details = [st.yer, st.durum].filter(Boolean).join(", ")
        spotEl.textContent = ` — ${details}`

        li.append(dot, nameEl, spotEl)
        placeList.appendChild(li)
      })
      actionCard.appendChild(placeList)
    }

    detailsBox.appendChild(actionCard)
  }

  function renderStepState(animate: boolean) {
    const scene = data.sahneler[currentSceneIdx]
    const steps = allComputedSteps[currentSceneIdx]
    const step = steps[currentStepIdx]

    // Update active step button state
    stepsBar.querySelectorAll<HTMLButtonElement>(".sahneler-step-btn").forEach((b, i) => {
      const active = i === currentStepIdx
      b.classList.toggle("is-active", active)
      b.setAttribute("aria-pressed", active ? "true" : "false")
    })

    // Update SVG captions
    sceneCaption.textContent = getSceneHeader(scene, currentSceneIdx)
    if (steps.length <= 1) {
      stepCaption.textContent = step.not || "Sabit Dizilim"
    } else {
      const cue = step.tetikleyici ? ` · ${step.tetikleyici}` : ""
      stepCaption.textContent = `${currentStepIdx + 1}/${steps.length}: ${step.baslik}${cue}`
    }

    const currPositions = computeActorPositions(step.placements, pointDict)
    const prevStep = currentStepIdx > 0 ? steps[currentStepIdx - 1] : null
    const prevPositions = prevStep ? computeActorPositions(prevStep.placements, pointDict) : null

    // Ensure all characters in this step have DOM nodes
    currPositions.forEach((_pos, charName) => ensureActorNode(charName))

    // Update actor positions
    actorDomNodes.forEach(({ g, nameText }, charName) => {
      const pos = currPositions.get(charName)
      if (!pos) {
        g.classList.add("is-hidden")
        return
      }

      const wasHidden = g.classList.contains("is-hidden")
      nameText.setAttribute("y", pos.labelAbove ? "-20" : "27")
      g.setAttribute("data-x", String(pos.x))
      g.setAttribute("data-y", String(pos.y))

      // If character just appeared (or scene switched with animate=false), snap without flying from (0,0)
      if (!animate || wasHidden) {
        const entryTr = step.transitions.find((t) => t.karakter === charName && t.kaynak)
        if (animate && wasHidden && entryTr?.kaynak) {
          const [kx, ky] = resolveSpotCoords(pointDict, entryTr.kaynak)
          g.classList.add("no-transition")
          g.style.transform = `translate(${kx}px, ${ky}px)`
          g.classList.remove("is-hidden")
          // Force reflow so browser animates from entry point to target point
          void g.getBoundingClientRect()
          g.classList.remove("no-transition")
          g.style.transform = `translate(${pos.x}px, ${pos.y}px)`
        } else {
          g.classList.add("no-transition")
          g.style.transform = `translate(${pos.x}px, ${pos.y}px)`
          g.classList.remove("is-hidden")
          void g.getBoundingClientRect()
          g.classList.remove("no-transition")
        }
      } else {
        g.style.transform = `translate(${pos.x}px, ${pos.y}px)`
      }
    })

    // Render dashed movement arrows for transitions in this step
    arrowsLayer.innerHTML = ""
    step.transitions.forEach((tr, idx) => {
      const destPos = currPositions.get(tr.karakter)
      if (!destPos) return
      let srcX: number | undefined
      let srcY: number | undefined

      const prevActorPos = prevPositions?.get(tr.karakter)
      if (prevActorPos) {
        srcX = prevActorPos.x
        srcY = prevActorPos.y
      } else if (tr.kaynak) {
        const [kx, ky] = resolveSpotCoords(pointDict, tr.kaynak)
        srcX = kx
        srcY = ky
      }

      if (srcX !== undefined && srcY !== undefined) {
        const meta = getCharMeta(tr.karakter)
        const dimmed = activeFilterChar !== null && activeFilterChar !== tr.karakter
        drawCurvedMovementArrow(
          arrowsLayer,
          srcX,
          srcY,
          destPos.x,
          destPos.y,
          meta.renk,
          tr.karakter,
          dimmed,
          idx,
        )
      }
    })

    applyFilterHighlight()
    renderDetails()
  }

  function selectScene(idx: number, updateUrl: boolean = true) {
    currentSceneIdx = Math.max(0, Math.min(data.sahneler.length - 1, idx))
    currentStepIdx = 0
    sceneSelect.value = String(currentSceneIdx)
    prevSceneBtn.disabled = currentSceneIdx === 0
    nextSceneBtn.disabled = currentSceneIdx === data.sahneler.length - 1

    if (updateUrl) {
      const sc = data.sahneler[currentSceneIdx]
      const url = new URL(window.location.href)
      url.searchParams.set("sahne", sc.id || String(currentSceneIdx + 1))
      window.history.replaceState({}, "", url)
    }

    const steps = allComputedSteps[currentSceneIdx]
    const sceneChars = getSceneCharacters(steps)
    renderFilterPills(sceneChars)
    renderStepButtons(steps)
    renderStepState(false)
  }

  // Event listeners
  sceneSelect.addEventListener(
    "change",
    () => {
      selectScene(Number(sceneSelect.value))
    },
    { signal: abortCtrl.signal },
  )

  prevSceneBtn.addEventListener(
    "click",
    () => {
      if (currentSceneIdx > 0) selectScene(currentSceneIdx - 1)
    },
    { signal: abortCtrl.signal },
  )

  nextSceneBtn.addEventListener(
    "click",
    () => {
      if (currentSceneIdx < data.sahneler.length - 1) selectScene(currentSceneIdx + 1)
    },
    { signal: abortCtrl.signal },
  )

  let waFeedbackTimer: number | undefined
  waBtn.addEventListener(
    "click",
    async () => {
      const scene = data.sahneler[currentSceneIdx]
      const steps = allComputedSteps[currentSceneIdx]
      const text = buildWhatsAppText(scene, currentSceneIdx, steps)
      const ok = await copyTextToClipboard(text)
      const labelEl = waBtn.querySelector(".sahneler-btn-label")
      if (labelEl) {
        labelEl.textContent = ok ? "✓ Panoya Kopyalandı!" : "Kopyalanamadı"
      }
      waBtn.classList.add("is-success")
      if (waFeedbackTimer) window.clearTimeout(waFeedbackTimer)
      waFeedbackTimer = window.setTimeout(() => {
        if (labelEl) labelEl.textContent = "WhatsApp Metni Kopyala"
        waBtn.classList.remove("is-success")
      }, 2200)
    },
    { signal: abortCtrl.signal },
  )

  let pngFeedbackTimer: number | undefined
  pngBtn.addEventListener(
    "click",
    async () => {
      const scene = data.sahneler[currentSceneIdx]
      const steps = allComputedSteps[currentSceneIdx]
      const labelEl = pngBtn.querySelector(".sahneler-btn-label")
      pngBtn.disabled = true
      if (labelEl) labelEl.textContent = "Hazırlanıyor…"
      try {
        const baseName = slugifyFilePart(scene.id || scene.etiket || scene.baslik)
        const stepPart = steps.length > 1 ? `-adim-${currentStepIdx + 1}` : ""
        await downloadStageAsPng(svg, `${baseName}${stepPart}.png`)
        if (labelEl) labelEl.textContent = "✓ PNG İndirildi!"
        pngBtn.classList.add("is-success")
      } catch {
        if (labelEl) labelEl.textContent = "Görsel oluşturulamadı"
      } finally {
        pngBtn.disabled = false
        if (pngFeedbackTimer) window.clearTimeout(pngFeedbackTimer)
        pngFeedbackTimer = window.setTimeout(() => {
          if (labelEl) labelEl.textContent = "Görseli İndir (PNG)"
          pngBtn.classList.remove("is-success")
        }, 2200)
      }
    },
    { signal: abortCtrl.signal },
  )

  selectScene(currentSceneIdx, false)
}

document.addEventListener("nav", () => {
  initSahnelerApp()
})
