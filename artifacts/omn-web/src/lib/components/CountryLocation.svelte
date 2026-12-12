<script lang="ts">
  import { countryFlagEmoji } from '$lib/phone'

  let {
    city,
    country,
  }: {
    city?: string | null
    country?: string | null
  } = $props()

  function formatLocationName(value: string | null | undefined): string {
    const trimmed = value?.trim() ?? ''
    if (!trimmed || trimmed !== trimmed.toLocaleLowerCase('en')) return trimmed
    return trimmed.replace(/(^|[\s-])\p{L}/gu, (letter) => letter.toLocaleUpperCase('en'))
  }

  const cityLabel = $derived(formatLocationName(city))
  const countryLabel = $derived(formatLocationName(country))
  const flag = $derived(countryFlagEmoji(countryLabel))
</script>

<span class="country-location">
  {#if cityLabel}
    <span>{cityLabel}</span>
  {/if}
  {#if countryLabel}
    {#if cityLabel}<span class="country-separator" aria-hidden="true">·</span>{/if}
    {#if flag}
      <span class="country-flag" role="img" aria-label="Flag of {countryLabel}">{flag}</span>
    {/if}
    <span>{countryLabel}</span>
  {/if}
  {#if !cityLabel && !countryLabel}
    <span>Location not listed</span>
  {/if}
</span>

<style>
  .country-location {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    flex-wrap: wrap;
    color: var(--color-muted);
    line-height: 1.4;
  }

  .country-separator {
    opacity: 0.65;
  }

  .country-flag {
    flex: 0 0 auto;
    font-size: 1.08em;
    line-height: 1;
  }
</style>
