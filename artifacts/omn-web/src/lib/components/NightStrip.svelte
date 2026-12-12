<script lang="ts">
  import { formatMoney } from '$lib/api'

  export interface NightStripDay {
    id?: string
    dayNumber: number
    date?: string
    isTonight: boolean
    confirmedPct: number
    fundedPct: number
    targetMinor?: number
    confirmedMinor?: number
    fundedMinor?: number
    shortageMinor?: number
    shortageMeals?: number
    shortageWater?: number
    shortageVolunteers?: number
  }

  let {
    days = [],
    selectedDayNumber = null,
    compact = false,
    view = 'strip',
    currency = 'INR',
    onSelect,
  }: {
    days: NightStripDay[]
    selectedDayNumber?: number | null
    compact?: boolean
    view?: 'strip' | 'calendar'
    currency?: string
    onSelect?: (day: NightStripDay) => void
  } = $props()

  const uid = Math.random().toString(36).slice(2, 7)

  function shortDate(iso?: string): string {
    if (!iso) return ''
    const d = new Date(`${iso}T00:00:00Z`)
    return d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric', timeZone: 'UTC' })
  }
</script>

<div class="night-strip-wrap" class:compact>
  {#if !compact}
    <div class="legend">
      <span class="legend-item">
        <span class="swatch swatch-confirmed" aria-hidden="true"></span>
        <span>Covered (confirmed)</span>
      </span>
      <span class="legend-item">
        <span class="swatch swatch-funded" aria-hidden="true"></span>
        <span>Funded (awaiting confirm)</span>
      </span>
      <span class="legend-item">
        <span class="swatch swatch-open" aria-hidden="true"></span>
        <span>Open gap</span>
      </span>
      <span class="legend-item">
        <span class="swatch swatch-tonight" aria-hidden="true"></span>
        <span>Tonight</span>
      </span>
    </div>
  {/if}

  {#if view === 'calendar' && !compact}
    <!-- BIG CALENDAR VIEW: 6x5 spacious tiles -->
    <div class="calendar-grid" role="list" aria-label="30-night Ramadan iftar calendar">
      {#each days as day (day.dayNumber)}
        {@const isSelected = selectedDayNumber === day.dayNumber}
        {@const confirmedH = Math.max(0, Math.min(100, day.confirmedPct))}
        {@const fundedH = Math.max(0, Math.min(100 - confirmedH, day.fundedPct))}
        {@const isCovered = (day.shortageMinor ?? 0) === 0 && confirmedH >= 100}
        <button
          type="button"
          class="cal-cell"
          class:tonight={day.isTonight}
          class:selected={isSelected}
          onclick={() => onSelect?.(day)}
          aria-pressed={isSelected}
        >
          <div class="cal-top">
            <span class="cal-night num">Night {day.dayNumber}</span>
            {#if day.isTonight}
              <span class="cal-tonight-tag">Tonight</span>
            {:else if day.date}
              <span class="cal-date">{shortDate(day.date)}</span>
            {/if}
          </div>

          <div class="cal-mid">
            {#if isCovered}
              <span class="cal-covered">Covered</span>
            {:else if day.shortageMinor !== undefined}
              <span class="cal-amount num">{formatMoney(day.shortageMinor, currency)}</span>
              <span class="cal-sub">remaining</span>
            {/if}
          </div>

          <!-- Big horizontal coverage bar: solid pine (confirmed) + hatched (funded) -->
          <div class="cal-bar" aria-hidden="true">
            <div class="cal-bar-confirmed" style="width: {confirmedH}%;"></div>
            <div class="cal-bar-funded" style="width: {fundedH}%;"></div>
          </div>

          <div class="cal-foot num">
            <span>{confirmedH}% confirmed</span>
            {#if fundedH > 0}
              <span>+{fundedH}%</span>
            {/if}
          </div>
        </button>
      {/each}
    </div>
  {:else}
    <div class="strip-grid" class:compact role="list" aria-label="30-night Ramadan iftar coverage">
      {#each days as day (day.dayNumber)}
        {@const isSelected = selectedDayNumber === day.dayNumber}
        {@const confirmedH = Math.max(0, Math.min(100, day.confirmedPct))}
        {@const fundedH = Math.max(0, Math.min(100 - confirmedH, day.fundedPct))}
        {@const label = `Night ${day.dayNumber}${day.isTonight ? ' (tonight)' : ''}: ${confirmedH}% confirmed, ${fundedH}% funded`}
        {#if compact}
          <div
            class="cell cell-compact"
            class:tonight={day.isTonight}
            title={label}
            role="listitem"
            aria-label={label}
          >
            <svg viewBox="0 0 20 20" class="cell-svg" aria-hidden="true">
              <defs>
                <pattern
                  id="hatch-{uid}-{day.dayNumber}"
                  width="4"
                  height="4"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <line x1="0" y1="0" x2="0" y2="4" stroke="var(--pine)" stroke-width="1.6" />
                </pattern>
              </defs>
              {#if fundedH > 0}
                <rect
                  x="0"
                  y={20 - ((confirmedH + fundedH) / 100) * 20}
                  width="20"
                  height={(fundedH / 100) * 20}
                  fill="url(#hatch-{uid}-{day.dayNumber})"
                />
              {/if}
              {#if confirmedH > 0}
                <rect
                  x="0"
                  y={20 - (confirmedH / 100) * 20}
                  width="20"
                  height={(confirmedH / 100) * 20}
                  fill="var(--pine)"
                />
              {/if}
            </svg>
          </div>
        {:else}
          <button
            type="button"
            class="cell"
            class:tonight={day.isTonight}
            class:selected={isSelected}
            onclick={() => onSelect?.(day)}
            title={label}
            aria-label={label}
            aria-pressed={isSelected}
          >
            <svg viewBox="0 0 24 24" class="cell-svg" aria-hidden="true">
              <defs>
                <pattern
                  id="hatch-{uid}-{day.dayNumber}"
                  width="4"
                  height="4"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <line x1="0" y1="0" x2="0" y2="4" stroke="var(--pine)" stroke-width="1.6" />
                </pattern>
              </defs>
              {#if fundedH > 0}
                <rect
                  x="0"
                  y={24 - ((confirmedH + fundedH) / 100) * 24}
                  width="24"
                  height={(fundedH / 100) * 24}
                  fill="url(#hatch-{uid}-{day.dayNumber})"
                />
              {/if}
              {#if confirmedH > 0}
                <rect
                  x="0"
                  y={24 - (confirmedH / 100) * 24}
                  width="24"
                  height={(confirmedH / 100) * 24}
                  fill="var(--pine)"
                />
              {/if}
            </svg>
            <span class="day-num num" class:inverted={confirmedH >= 55}>{day.dayNumber}</span>
          </button>
        {/if}
      {/each}
    </div>
  {/if}
</div>

<style>
  .night-strip-wrap {
    display: flex;
    flex-direction: column;
    gap: var(--space-md);
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-md);
    font-size: var(--text-xs);
    color: var(--ink-muted);
  }

  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: var(--space-xs);
  }

  .swatch {
    width: 13px;
    height: 13px;
    border: 1px solid var(--line-strong);
    display: inline-block;
  }

  .swatch-confirmed {
    background: var(--pine);
    border-color: var(--pine);
  }

  .swatch-funded {
    background: repeating-linear-gradient(
      45deg,
      var(--pine),
      var(--pine) 2px,
      transparent 2px,
      transparent 4px
    );
  }

  .swatch-open {
    background: var(--paper);
  }

  .swatch-tonight {
    background: var(--paper);
    border: 2px solid var(--ink);
  }

  /* BIG CALENDAR VIEW */
  .calendar-grid {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 8px;
  }

  .cal-cell {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    text-align: left;
    min-height: 112px;
    padding: 12px;
    border: 1px solid var(--line-strong);
    background: var(--paper);
    color: var(--ink);
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .cal-cell:hover {
    background: var(--pine-soft);
  }

  .cal-cell.tonight {
    border: 2px solid var(--ink);
    background: var(--pine-soft);
  }

  .cal-cell.selected {
    outline: 2px solid var(--pine);
    outline-offset: 2px;
  }

  .cal-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-xs);
  }

  .cal-night {
    font-family: var(--font-serif);
    font-size: 16px;
    font-weight: 600;
    color: var(--ink);
  }

  .cal-date {
    font-size: 12px;
    color: var(--ink-muted);
  }

  .cal-tonight-tag {
    font-size: 11px;
    font-weight: 600;
    padding: var(--space-3xs) var(--space-xs);
    border-radius: var(--radius-pill);
    background: var(--pine);
    color: var(--paper);
  }

  .cal-mid {
    display: flex;
    flex-direction: column;
    margin: 8px 0;
  }

  .cal-amount {
    font-size: 17px;
    font-weight: 600;
    color: var(--ink);
    line-height: 1.15;
  }

  .cal-sub {
    font-size: 12px;
    color: var(--ink-muted);
  }

  .cal-covered {
    font-size: 14px;
    font-weight: 600;
    color: var(--pine);
  }

  .cal-bar {
    height: 8px;
    width: 100%;
    border: 1px solid var(--line-strong);
    background: var(--paper);
    display: flex;
    overflow: hidden;
  }

  .cal-bar-confirmed {
    height: 100%;
    background: var(--pine);
  }

  .cal-bar-funded {
    height: 100%;
    background: repeating-linear-gradient(
      45deg,
      var(--pine),
      var(--pine) 2px,
      transparent 2px,
      transparent 4px
    );
  }

  .cal-foot {
    display: flex;
    justify-content: space-between;
    font-size: 11px;
    color: var(--ink-muted);
    margin-top: var(--space-xs);
  }

  /* COMPACT STRIP */
  .strip-grid {
    display: grid;
    grid-template-columns: repeat(30, minmax(0, 1fr));
    gap: var(--space-2xs);
  }

  .strip-grid.compact {
    gap: 2px;
    max-width: 300px;
  }

  .cell {
    position: relative;
    aspect-ratio: 1 / 1;
    border: 1px solid var(--line-strong);
    background: var(--paper);
    padding: 0;
    cursor: pointer;
    overflow: hidden;
  }

  .cell-compact {
    cursor: default;
    border-color: var(--line);
  }

  .cell.tonight {
    border: 2px solid var(--ink);
  }

  .cell-svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
  }

  .day-num {
    position: relative;
    z-index: 1;
    font-size: 11px;
    font-weight: 500;
    color: var(--ink);
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
  }

  .day-num.inverted {
    color: var(--paper);
  }

  @media (max-width: 1024px) {
    .calendar-grid {
      grid-template-columns: repeat(5, minmax(0, 1fr));
    }
  }

  @media (max-width: 720px) {
    .calendar-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  @media (max-width: 460px) {
    .calendar-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
