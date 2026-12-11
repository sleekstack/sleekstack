/** @jsxImportSource @sleekstack/ui */
import { useRanger } from '@sleekstack/ranger'
import { useLocal, useRef } from '@sleekstack/ui'
import { shell } from './_messages'

/** The days an article was published between, both included; an absent end is open. */
export interface Published {
  readonly since?: string
  readonly until?: string
}

// The slider spans the last year, a day a step, as days before today; a handle at an end leaves that end open.
const SPAN = 365
const DAY = 86_400_000
const daysAgo = (n: number) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10)

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/
/** A day's handle value (days before today), clamped to the slider. */
const handleOf = (day: string) =>
  -Math.min(SPAN, Math.max(0, Math.round((Date.parse(daysAgo(0)) - Date.parse(day)) / DAY)))

/** The range a query string names (`?since=2026-01-31&until=2026-02-28`); a malformed end is open. */
export const publishedOf = (search: string): Published => {
  const q = new URLSearchParams(search)
  const day = (name: string) => {
    const v = q.get(name)
    return v !== null && DAY_PATTERN.test(v) && !Number.isNaN(Date.parse(v)) ? { [name]: v } : {}
  }
  return { ...day('since'), ...day('until') }
}

/** The query string for a range, with its `?` (or `''` when both ends are open). */
export const searchOf = (range: Published) => {
  const q = new URLSearchParams(range as Record<string, string>).toString()
  return q === '' ? '' : `?${q}`
}

/** The range two handle values pick: open at the slider's ends. */
const toPublished = ([from, to]: ReadonlyArray<number>): Published => ({
  ...(from! > -SPAN && { since: daysAgo(-from!) }),
  ...(to! < 0 && { until: daysAgo(-to!) }),
})

/**
 * A two-handle slider over the last year that picks the Global Feed's published days. `onChange` gets the range when a
 * handle is released or moved by an arrow key, not while it is dragged. The handles start at
 * `value`, the range the page's URL names.
 */
export const PublishedRange = function* ({
  value,
  onChange,
}: {
  value: Published
  onChange: (range: Published) => void
}) {
  const [values, setValues] = yield* useLocal<ReadonlyArray<number>>([
    value.since ? handleOf(value.since) : -SPAN,
    value.until ? handleOf(value.until) : 0,
  ])
  const track = yield* useRef<HTMLDivElement>(null)
  const { t, date } = yield* shell.use
  const ranger = yield* useRanger<HTMLDivElement>({
    getRangerElement: () => track.current,
    values,
    min: -SPAN,
    max: 0,
    stepSize: 1,
    onChange: (r) => {
      setValues(r.sortedValues)
      onChange(toPublished(r.sortedValues))
    },
  })
  const handles = ranger.handles()
  const label = (value: number, open: string) => (value === -SPAN || value === 0 ? open : date(daysAgo(-value)))
  const from = label(handles[0]!.value, t('yearAgo'))
  const to = label(handles[1]!.value, t('today'))
  const between = ranger.getSteps()[1]!
  return (
    <div class="published-range">
      <p class="published-label">{t('published', { from, to })}</p>
      <div
        ref={track}
        style="position: relative; height: 6px; margin: 12px 8px 20px; background: #ddd; border-radius: 3px"
      >
        <div
          style={`position: absolute; top: 0; height: 100%; background: #5cb85c; left: ${between.left}%; width: ${between.width}%`}
        />
        {handles.map((h, i) => (
          <button
            key={String(i)}
            type="button"
            role="slider"
            class={h.isActive ? 'handle active' : 'handle'}
            aria-label={t(i === 0 ? 'publishedFrom' : 'publishedUntil')}
            aria-valuemin={String(-SPAN)}
            aria-valuemax="0"
            aria-valuenow={String(h.value)}
            aria-valuetext={i === 0 ? from : to}
            style={`position: absolute; top: 50%; left: ${ranger.getPercentageForValue(h.value)}%; transform: translate(-50%, -50%); width: 16px; height: 16px; padding: 0; border-radius: 50%; border: 2px solid #5cb85c; background: #fff`}
            onKeyDown={h.onKeyDownHandler}
            onMouseDown={h.onMouseDownHandler}
            onTouchStart={h.onTouchStart}
          />
        ))}
      </div>
    </div>
  )
}
