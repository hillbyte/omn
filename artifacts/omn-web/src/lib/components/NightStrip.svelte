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
  }

  let {
    days = [],
    selectedDayNumber = null,
    compact = false,
    currency = 'INR',
    onSelect,
  }: {
    days: NightStripDay[]
    selectedDayNumber?: number | null
    compact?: boolean
    currency?: string
    onSelect?: (day: NightStripDay) => void
  } = $props()

  const uid = Math.random().toString(36).slice(2, 7)
</script>

<div class="night-strip-wrap" class:compact>
  {#if !compact}
    <div class="legend">
      <span class="legend-item">
        <span class="swatch swatch-confirmed" aria-hidden="true"></span>
        <span>Confirmed (covered)</span>
      </span>
      <span class="legend-item">
        <span class="swatch swatch-funded" aria-hidden="true"></span>
        <span>Pledged or paid (funded)</span>
      </span>
      <span class="legend-item">
        <span class="swatch swatch-open" aria-hidden="true"></span>
        <span>Remaining shortage</span>
      </span>
      <span class="legend-item">
        <span class="swatch swatch-tonight" aria-hidden="true"></span>
        <span>Tonight</span>
      </span>
    </div>
  {/if}

  <div class="strip-grid" class:compact role="list" aria-label="30-night Ramadan iftar coverage">
    {#each days as day (day.dayNumber)}
      {@const isSelected = selectedDayNumber === day.dayNumber}
      {@const confirmedH = Math.max(0, Math.min(100, day.confirmedPct))}
      {@const fundedH = Math.max(0, Math.min(100 - confirmedH, day.fundedPct))}
      {@const label = `Night ${day.dayNumber}${day.isTonight ? ' (tonight)' : ''}: ${confirmedH}% confirmed, ${fundedH}% funded${
        day.shortageMinor !== undefined ? `, ${formatMoney(day.shortageMinor, currency)} remaining` : ''
      }`}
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
</div>

<style>
  .night-strip-wrap {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    font-size: 14px;
    color: var(--ink-muted);
  }

  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .swatch {
    width: 14px;
    height: 14px;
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

  .strip-grid {
    display: grid;
    grid-template-columns: repeat(30, minmax(0, 1fr));
    gap: 3px;
  }

  .strip-grid.compact {
    gap: 2px;
    max-width: 360px;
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

  .cell.selected {
    outline: 2px solid var(--pine);
    outline-offset: 1px;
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
    line-height: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
  }

  .day-num.inverted {
    color: var(--paper);
  }

  @media (max-width: 900px) {
    .strip-grid:not(.compact) {
      grid-template-columns: repeat(15, minmax(0, 1fr));
    }
  }

  @media (max-width: 520px) {
    .strip-grid:not(.compact) {
      grid-template-columns: repeat(10, minmax(0, 1fr));
    }
  }
</style>
