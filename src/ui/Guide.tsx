import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, CircleHelp, X } from 'lucide-react'
import type { AuctionEvent } from '../engine/types.ts'
import { GUIDES, type GuideRole } from './guides.ts'

interface Box { x: number; y: number; w: number; h: number }
const PAD = 6, GAP = 14, EDGE = 12

/** The visible area covered by everything a step points at. */
function measure(selector: string): Box | null {
  const rects = [...document.querySelectorAll(selector)].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0)
  if (!rects.length) return null
  const x = Math.max(4, Math.min(...rects.map((r) => r.left)) - PAD), y = Math.max(4, Math.min(...rects.map((r) => r.top)) - PAD)
  const right = Math.min(innerWidth - 4, Math.max(...rects.map((r) => r.right)) + PAD), bottom = Math.min(innerHeight - 4, Math.max(...rects.map((r) => r.bottom)) + PAD)
  return right > x && bottom > y ? { x, y, w: right - x, h: bottom - y } : null
}
/** Beside the target where there is room, otherwise inside its lower right corner. */
function place(box: Box | null, w: number, h: number) {
  const fitX = (x: number) => Math.max(EDGE, Math.min(x, innerWidth - w - EDGE)), fitY = (y: number) => Math.max(EDGE, Math.min(y, innerHeight - h - EDGE))
  if (!box) return { left: fitX((innerWidth - w) / 2), top: fitY((innerHeight - h) / 2) }
  if (box.y + box.h + GAP + h < innerHeight - EDGE) return { left: fitX(box.x), top: box.y + box.h + GAP }
  if (box.x + box.w + GAP + w < innerWidth - EDGE) return { left: box.x + box.w + GAP, top: fitY(box.y) }
  if (box.x - GAP - w > EDGE) return { left: box.x - GAP - w, top: fitY(box.y) }
  if (box.y - GAP - h > EDGE) return { left: fitX(box.x), top: box.y - GAP - h }
  return { left: fitX(box.x + box.w - w - GAP), top: fitY(box.y + box.h - h - GAP) }
}

function Tour({ ev, role, onClose }: { ev: AuctionEvent; role: GuideRole; onClose: () => void }) {
  const steps = GUIDES[role], [at, setAt] = useState(0), step = steps[at]
  const [box, setBox] = useState<Box | null>(null), [size, setSize] = useState({ w: 380, h: 240 })
  const dialog = useRef<HTMLDialogElement>(null), card = useRef<HTMLElement>(null)
  const go = useNavigate(), path = useLocation().pathname
  const start = useRef({ path, tab: [...document.querySelectorAll('.tabs [role=tab]')].findIndex((t) => t.getAttribute('aria-selected') === 'true') })
  const sections = useMemo(() => [...new Set(steps.map((s) => s.section))], [steps])

  useEffect(() => { const d = dialog.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  // Open the page or tab a step lives on, bring it into view, then follow it as live data moves it.
  useEffect(() => {
    if (step.path && step.path !== path) { go(step.path); return }
    if (step.tab !== undefined) document.querySelectorAll<HTMLElement>('.tabs [role=tab]')[step.tab]?.click()
    setBox(null)
    let shown = false
    const follow = () => {
      if (!shown) { const el = document.querySelector(step.target); if (el) { shown = true; el.scrollIntoView({ block: 'center', inline: 'nearest' }) } }
      const next = measure(step.target)
      setBox((old) => (old && next && old.x === next.x && old.y === next.y && old.w === next.w && old.h === next.h ? old : next))
    }
    const first = requestAnimationFrame(follow), timer = setInterval(follow, 120)
    return () => { cancelAnimationFrame(first); clearInterval(timer) }
  }, [step, path, go])
  useLayoutEffect(() => {
    const r = card.current!.getBoundingClientRect()
    if (Math.abs(r.width - size.w) > 1 || Math.abs(r.height - size.h) > 1) setSize({ w: r.width, h: r.height })
  })

  const finish = () => {
    if (start.current.path !== path) go(start.current.path)
    else if (start.current.tab >= 0) document.querySelectorAll<HTMLElement>('.tabs [role=tab]')[start.current.tab]?.click()
    onClose()
  }
  const move = (by: number) => { const next = at + by; if (next >= steps.length) finish(); else if (next >= 0) setAt(next) }
  return (
    <dialog ref={dialog} className="guide" aria-label="Guide" onCancel={(e) => { e.preventDefault(); finish() }}
      onKeyDown={(e) => { if ((e.target as HTMLElement).tagName === 'SELECT') return; if (e.key === 'ArrowRight') move(1); if (e.key === 'ArrowLeft') move(-1) }}>
      {box ? <i className="spot" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} /> : <i className="shade" />}
      <section ref={card} data-wide={step.wide} style={place(box, size.w, size.h)}>
        <header>
          <select aria-label="Go to step" value={at} onChange={(e) => setAt(Number(e.target.value))}>
            {sections.map((s) => <optgroup key={s} label={s}>{steps.map((x, i) => x.section === s && <option key={i} value={i}>{x.title}</option>)}</optgroup>)}
          </select>
          <span>{at + 1} of {steps.length}</span>
          <button aria-label="Close guide" onClick={finish}><X size={18} /></button>
        </header>
        <div aria-live="polite"><h2>{step.title}</h2>{step.text(ev).map((p, i) => <p key={i}>{p}</p>)}</div>
        <footer>
          <button className="btn" disabled={at === 0} onClick={() => move(-1)}><ArrowLeft />Back</button>
          <button className="btn primary" autoFocus onClick={() => move(1)}>{at === steps.length - 1 ? 'Finish' : 'Next'}{at < steps.length - 1 && <ArrowRight />}</button>
        </footer>
      </section>
    </dialog>
  )
}

export function Guide({ ev, role }: { ev: AuctionEvent; role: GuideRole }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="guidebtn" onClick={() => setOpen(true)}><CircleHelp size={16} />Guide</button>
      {open && createPortal(<Tour ev={ev} role={role} onClose={() => setOpen(false)} />, document.body)}
    </>
  )
}
