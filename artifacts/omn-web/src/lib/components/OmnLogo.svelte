<script lang="ts">
  let { size = 44, tone = 'forest' }: { size?: number; tone?: 'forest' | 'lime' } = $props()

  const tileFill = $derived(tone === 'lime' ? 'var(--color-lime)' : 'var(--color-forest)')
  const lineColor = $derived(tone === 'lime' ? 'var(--color-forest)' : 'var(--color-lime)')
  const letterColor = $derived(tone === 'lime' ? 'var(--color-forest)' : 'var(--color-forest-ink)')
</script>

<svg
  class="omn-logo-mark"
  width={size}
  height={size}
  viewBox="0 0 48 48"
  fill="none"
  xmlns="http://www.w3.org/2000/svg"
  aria-hidden="true"
  focusable="false"
>
  <rect x="1" y="1" width="46" height="46" rx="14" fill={tileFill} />
  <path
    class="mihrab-outline"
    d="M8.5 37V21.8C8.5 14.5 14.6 8.6 24 5.1C33.4 8.6 39.5 14.5 39.5 21.8V37"
    stroke={lineColor}
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
  <path
    d="M14 31.2V23.2C14 19 18.1 15.5 24 13.2C29.9 15.5 34 19 34 23.2V31.2"
    stroke={lineColor}
    stroke-opacity=".52"
    stroke-width="1.25"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
  <path d="M9 35.5H29" stroke={lineColor} stroke-opacity=".64" stroke-width="1" />
  <rect
    x="28.5"
    y="30"
    width="17"
    height="10"
    rx="4"
    fill={tileFill}
    stroke={lineColor}
    stroke-opacity=".88"
    stroke-width="1"
  />
  <text
    x="37"
    y="36.8"
    text-anchor="middle"
    fill={letterColor}
    font-family="Plus Jakarta Sans, sans-serif"
    font-size="6.2"
    font-weight="800"
    letter-spacing=".18"
  >OMN</text>
  <circle cx="24" cy="9.5" r="1.1" fill={lineColor} />
</svg>

<style>
  .omn-logo-mark {
    display: block;
    flex: 0 0 auto;
    overflow: visible;
    user-select: none;
    animation: mark-arrive 680ms cubic-bezier(0.16, 1, 0.3, 1) both;
  }

  .mihrab-outline {
    stroke-dasharray: 92;
    stroke-dashoffset: 92;
    animation: arch-reveal 780ms 90ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
  }

  @keyframes mark-arrive {
    from { opacity: 0; transform: translateY(5px) scale(.94); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }

  @keyframes arch-reveal {
    to { stroke-dashoffset: 0; }
  }

  @media (prefers-reduced-motion: reduce) {
    .omn-logo-mark,
    .mihrab-outline {
      animation: none;
      stroke-dashoffset: 0;
    }
  }
</style>
