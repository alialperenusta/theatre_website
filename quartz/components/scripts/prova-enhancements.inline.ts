const TR_MONTHS: Record<string, number> = {
  oca: 0,
  ocak: 0,
  şub: 1,
  sub: 1,
  şubat: 1,
  subat: 1,
  mar: 2,
  mart: 2,
  nis: 3,
  nisan: 3,
  may: 4,
  mayıs: 4,
  mayis: 4,
  haz: 5,
  haziran: 5,
  tem: 6,
  temmuz: 6,
  ağu: 7,
  agu: 7,
  ağustos: 7,
  agustos: 7,
  eyl: 8,
  eylül: 8,
  eylul: 8,
  eki: 9,
  ekim: 9,
  kas: 10,
  kasım: 10,
  kasim: 10,
  ara: 11,
  aralık: 11,
  aralik: 11,
}

interface ParsedDateRange {
  start: Date
  end: Date
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

function parseTurkishTableDate(rawText: string, refToday: Date): ParsedDateRange | null {
  const clean = rawText.trim().replace(/\s+/g, " ")
  if (!clean) return null

  const match = clean.match(/^(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?\s+([A-Za-zÇĞİÖŞÜçğıöşü]+)/)
  if (!match) return null

  const startDay = parseInt(match[1], 10)
  const endDay = match[2] ? parseInt(match[2], 10) : startDay
  const monthKey = match[3].toLocaleLowerCase("tr-TR")
  const month = TR_MONTHS[monthKey]
  if (month === undefined || Number.isNaN(startDay)) return null

  const curMonth = refToday.getMonth()
  let year = refToday.getFullYear()
  if (month - curMonth < -6) {
    year += 1
  } else if (month - curMonth > 6) {
    year -= 1
  }

  return {
    start: new Date(year, month, startDay),
    end: new Date(year, month, endDay),
  }
}

function formatRelativeDayBadge(start: Date, end: Date, today: Date): string {
  const diffStart = Math.round((start.getTime() - today.getTime()) / 86400000)
  const diffEnd = Math.round((end.getTime() - today.getTime()) / 86400000)

  if (diffStart <= 0 && diffEnd >= 0) return "Bugün"
  if (diffStart === 1) return "Yarın"
  if (diffStart > 1 && diffStart <= 14) return `${diffStart} gün sonra`
  return "Yaklaşan"
}

interface RehearsalRow {
  dateText: string
  timeText: string
  placeText: string
  noteText: string
  range: ParsedDateRange
}

function extractUpcomingRowsFromDoc(doc: Document, today: Date): RehearsalRow[] {
  const table = doc.querySelector("article table")
  if (!table) return []

  const rows: RehearsalRow[] = []
  table.querySelectorAll("tbody tr").forEach((tr) => {
    // Skip strikethrough / cancelled rows
    if (tr.querySelector("del, s")) return
    const cells = tr.querySelectorAll("td")
    if (cells.length < 3) return

    const dateText = (cells[0].textContent ?? "").trim()
    const timeText = (cells[1].textContent ?? "").trim()
    const placeText = (cells[2].textContent ?? "").trim()
    const noteText = (cells[3]?.textContent ?? "").trim()

    if (/iptal/i.test(noteText)) return

    const range = parseTurkishTableDate(dateText, today)
    if (!range) return

    rows.push({ dateText, timeText, placeText, noteText, range })
  })

  return rows
}

async function initHomePageEnhancements(abortCtrl: AbortController) {
  const card = document.getElementById("next-rehearsal-card")
  const latestLink = document.getElementById("latest-prova-link") as HTMLAnchorElement | null
  const latestSub = document.getElementById("latest-prova-sub")
  if (!card && !latestLink) return

  const basePath = document.body?.dataset?.basepath ?? ""

  // 1. Update "Son Prova Notu" card from Quartz contentIndex (fetchData)
  if (latestLink && typeof fetchData !== "undefined") {
    fetchData
      .then((idx) => {
        if (abortCtrl.signal.aborted) return
        const entries = Object.values(idx.content || idx) as Array<{
          slug?: string
          title?: string
        }>
        const provaEntries = entries
          .filter((e) => e.slug && /^provalar\/\d{4}-\d{2}-\d{2}/.test(e.slug))
          .sort((a, b) => (b.slug ?? "").localeCompare(a.slug ?? ""))

        if (provaEntries.length > 0) {
          const newest = provaEntries[0]
          const newestSlug = newest.slug ?? "provalar"
          latestLink.href = `${basePath}/${newestSlug}`
          if (latestSub) {
            latestSub.textContent = `${newest.title || newestSlug.replace("provalar/", "")} notları`
          }
        }
      })
      .catch(() => {})
  }

  // 2. Fetch /takvim/ and pick the next upcoming rehearsal automatically
  if (!card) return
  const bodyEl = card.querySelector(".next-rehearsal-body")
  const eyebrowEl = card.querySelector(".next-rehearsal-eyebrow")
  if (!bodyEl) return

  try {
    const res = await fetch(`${basePath}/takvim/`, {
      cache: "no-cache",
      signal: abortCtrl.signal,
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const html = await res.text()
    if (abortCtrl.signal.aborted) return

    const doc = new DOMParser().parseFromString(html, "text/html")
    const today = startOfDay(new Date())
    const rows = extractUpcomingRowsFromDoc(doc, today)

    const upcoming = rows
      .filter((r) => r.range.end.getTime() >= today.getTime())
      .sort((a, b) => a.range.start.getTime() - b.range.start.getTime())

    if (upcoming.length === 0) {
      bodyEl.textContent = "Takvimde yaklaşan prova görünmüyor."
      return
    }

    const next = upcoming[0]
    const badge = formatRelativeDayBadge(next.range.start, next.range.end, today)
    if (eyebrowEl) {
      eyebrowEl.innerHTML = ""
      const label = document.createElement("span")
      label.textContent = "Sonraki Prova"
      const pill = document.createElement("span")
      pill.className = badge === "Bugün" ? "next-rehearsal-badge is-today" : "next-rehearsal-badge"
      pill.textContent = badge
      eyebrowEl.append(label, pill)
    }

    bodyEl.innerHTML = ""
    const mainLine = document.createElement("div")
    mainLine.className = "next-rehearsal-main"
    const parts = [next.dateText, next.timeText, next.placeText].filter(Boolean)
    mainLine.textContent = parts.join(" · ")
    bodyEl.appendChild(mainLine)

    if (next.noteText) {
      const noteLine = document.createElement("div")
      noteLine.className = "next-rehearsal-note"
      noteLine.textContent = next.noteText
      bodyEl.appendChild(noteLine)
    }
  } catch {
    if (abortCtrl.signal.aborted) return
    bodyEl.textContent = "Güncel program için takvimi kontrol edin."
  }
}

function initTakvimEnhancements(abortCtrl: AbortController) {
  const slug = document.body?.dataset?.slug ?? ""
  if (slug !== "takvim/index" && slug !== "takvim") return

  const firstTable = document.querySelector("article table")
  if (!firstTable) return

  const tableWrap = firstTable.closest(".table-container") ?? firstTable
  const today = startOfDay(new Date())
  let pastCount = 0
  const pastRows: HTMLTableRowElement[] = []

  firstTable.querySelectorAll<HTMLTableRowElement>("tbody tr").forEach((tr) => {
    const firstTd = tr.querySelector("td")
    if (!firstTd) return
    const range = parseTurkishTableDate(firstTd.textContent ?? "", today)
    if (!range) return

    if (range.end.getTime() < today.getTime()) {
      pastCount++
      tr.classList.add("takvim-past-row", "is-collapsed")
      pastRows.push(tr)
    } else if (range.start.getTime() <= today.getTime() && range.end.getTime() >= today.getTime()) {
      tr.classList.add("takvim-today-row")
    }
  })

  if (pastCount > 0) {
    // Avoid duplicate toggle on back-forward cache
    const existing = document.querySelector(".takvim-past-toggle")
    if (existing) existing.remove()

    const toggleBtn = document.createElement("button")
    toggleBtn.type = "button"
    toggleBtn.className = "takvim-past-toggle"
    let showing = false
    const updateLabel = () => {
      toggleBtn.textContent = showing
        ? `Geçmiş tarihleri gizle (${pastCount})`
        : `Geçmiş tarihleri göster (${pastCount})`
    }
    updateLabel()

    toggleBtn.addEventListener(
      "click",
      () => {
        showing = !showing
        pastRows.forEach((r) => r.classList.toggle("is-collapsed", !showing))
        updateLabel()
      },
      { signal: abortCtrl.signal },
    )

    tableWrap.parentElement?.insertBefore(toggleBtn, tableWrap)
  }
}

function splitNoteSpeakers(rawLabel: string): string[] {
  const cleaned = rawLabel.replace(/[:：]+$/, "").trim()
  if (!cleaned) return []
  if (/^genel\s+not$/i.test(cleaned)) return ["Genel Not"]

  return cleaned
    .split(/\s*(?:-|–|,|\bve\b)\s*/i)
    .map((part) => part.replace(/'[aeıioöuü]+$/i, "").trim())
    .filter((p) => p.length > 0 && p.length <= 24)
}

function initProvaNoteFilter(abortCtrl: AbortController) {
  const slug = document.body?.dataset?.slug ?? ""
  if (!slug.startsWith("provalar/") || slug === "provalar/index") return

  const article = document.querySelector("article")
  if (!article) return

  const items = Array.from(article.querySelectorAll<HTMLLIElement>("li"))
  if (items.length === 0) return

  const itemTags = new Map<HTMLLIElement, string[]>()
  const counts = new Map<string, number>()

  items.forEach((li) => {
    const firstStrong = li.querySelector(
      ":scope > strong:first-child, :scope > p:first-child > strong:first-child",
    )
    if (!firstStrong) return
    const speakers = splitNoteSpeakers(firstStrong.textContent ?? "")
    if (speakers.length === 0) return
    itemTags.set(li, speakers)
    speakers.forEach((sp) => counts.set(sp, (counts.get(sp) ?? 0) + 1))
  })

  if (counts.size < 2) return

  const existingBar = article.querySelector(".prova-filter-bar")
  if (existingBar) existingBar.remove()

  const filterBar = document.createElement("div")
  filterBar.className = "prova-filter-bar"
  filterBar.setAttribute("role", "toolbar")
  filterBar.setAttribute("aria-label", "Kişiye göre not filtresi")

  // Sort speakers: characters by count desc, "Genel Not" at the end
  const speakerNames = [...counts.keys()].sort((a, b) => {
    if (a === "Genel Not") return 1
    if (b === "Genel Not") return -1
    return (counts.get(b) ?? 0) - (counts.get(a) ?? 0)
  })

  let activeFilter: string | null = null

  const applyFilter = () => {
    filterBar.querySelectorAll<HTMLButtonElement>(".prova-filter-pill").forEach((btn) => {
      const val = btn.dataset.speaker ?? ""
      const isSelected = (activeFilter === null && val === "") || activeFilter === val
      btn.classList.toggle("is-active", isSelected)
      btn.setAttribute("aria-pressed", isSelected ? "true" : "false")
    })

    items.forEach((li) => {
      if (!activeFilter) {
        li.classList.remove("prova-item-hidden")
        return
      }
      const tags = itemTags.get(li) ?? []
      const match =
        tags.includes(activeFilter) || (activeFilter !== "Genel Not" && tags.includes("Genel Not"))
      li.classList.toggle("prova-item-hidden", !match)
    })

    // Hide empty ULs and their preceding H2 when all items in that section are filtered out
    article.querySelectorAll<HTMLUListElement>("ul").forEach((ul) => {
      const visibleCount = ul.querySelectorAll("li:not(.prova-item-hidden)").length
      const empty = activeFilter !== null && visibleCount === 0
      ul.classList.toggle("prova-section-hidden", empty)
      const prev = ul.previousElementSibling
      if (prev && /^H[2-4]$/.test(prev.tagName)) {
        prev.classList.toggle("prova-section-hidden", empty)
      }
    })
  }

  const makePill = (label: string, value: string, count?: number) => {
    const btn = document.createElement("button")
    btn.type = "button"
    btn.className = "prova-filter-pill"
    btn.dataset.speaker = value
    btn.textContent = count !== undefined ? `${label} (${count})` : label
    btn.addEventListener(
      "click",
      () => {
        activeFilter = value === "" || activeFilter === value ? null : value
        applyFilter()
      },
      { signal: abortCtrl.signal },
    )
    return btn
  }

  filterBar.appendChild(makePill("Tümü", ""))
  speakerNames.forEach((name) => {
    filterBar.appendChild(makePill(name, name, counts.get(name)))
  })

  article.prepend(filterBar)
  applyFilter()
}

document.addEventListener("nav", () => {
  const abortCtrl = new AbortController()
  window.addCleanup(() => abortCtrl.abort())

  initHomePageEnhancements(abortCtrl)
  initTakvimEnhancements(abortCtrl)
  initProvaNoteFilter(abortCtrl)
})
