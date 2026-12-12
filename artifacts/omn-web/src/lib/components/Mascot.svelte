<script lang="ts">
  let {
    variant = 'mark',
    size = 32,
    tone = 'forest',
  }: {
    variant?: 'hero' | 'mark' | 'badge'
    size?: number
    tone?: 'forest' | 'lime'
  } = $props()

  const bgFill = $derived(tone === 'lime' ? 'var(--color-lime)' : 'var(--color-forest)')
  const strokeColor = $derived(tone === 'lime' ? 'var(--color-forest)' : 'var(--color-lime)')
  const innerFill = $derived(tone === 'lime' ? 'var(--color-forest)' : 'var(--color-forest-ink)')
</script>

<!-- Open Masjid Network brand mark: an open pointed mihrab archway symbolizing transparent community giving -->
<svg
  width={size}
  height={size}
  viewBox="0 0 36 36"
  fill="none"
  xmlns="http://www.w3.org/2000/svg"
  aria-hidden={variant !== 'hero'}
  role={variant === 'hero' ? 'img' : undefined}
  aria-label={variant === 'hero' ? 'Open Masjid Network architectural emblem' : undefined}
  class="omn-mark"
>
  <rect width="36" height="36" rx="10" fill={bgFill} />
  <path
    d="M10 27V17.2C10 12.6 13.5 8.8 18 6.5C22.5 8.8 26 12.6 26 17.2V27"
    stroke={strokeColor}
    stroke-width="2.2"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
  <path
    d="M14.2 27V19.4C14.2 17.1 15.8 15.2 18 14C20.2 15.2 21.8 17.1 21.8 19.4V27H14.2Z"
    fill={innerFill}
  />
  <circle cx="18" cy="11.2" r="1.5" fill={strokeColor} />
</svg>

<style>
  .omn-mark {
    display: block;
    flex-shrink: 0;
    user-select: none;
  }
</style>
