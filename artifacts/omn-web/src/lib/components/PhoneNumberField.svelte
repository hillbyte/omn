<script lang="ts">
  import type { PhoneCountryCode } from '$lib/phone'
  import { phoneCountryOptions } from '$lib/phone'

  let {
    id,
    label,
    number = $bindable(''),
    countryCode = $bindable<PhoneCountryCode>('IN'),
    placeholder = 'Enter phone number',
  }: {
    id: string
    label: string
    number?: string
    countryCode?: PhoneCountryCode
    placeholder?: string
  } = $props()
</script>

<div class="field phone-field">
  <label class="label" for={id}>{label}</label>
  <div class="phone-controls">
    <select
      class="input phone-country"
      bind:value={countryCode}
      aria-label="{label} country calling code"
    >
      {#each phoneCountryOptions as country (country.countryCode)}
        <option value={country.countryCode}>{country.name} (+{country.callingCode})</option>
      {/each}
    </select>
    <input
      {id}
      class="input phone-number"
      type="tel"
      inputmode="tel"
      autocomplete="tel-national"
      bind:value={number}
      maxlength="32"
      placeholder={placeholder}
    />
  </div>
</div>

<style>
  .phone-field {
    min-width: 0;
  }

  .phone-controls {
    display: grid;
    grid-template-columns: minmax(118px, 0.95fr) minmax(0, 1.05fr);
    gap: 8px;
    min-width: 0;
  }

  .phone-country,
  .phone-number {
    width: 100%;
    min-width: 0;
  }

  .phone-country {
    padding-right: 24px;
    text-overflow: ellipsis;
  }

  @media (max-width: 360px) {
    .phone-controls {
      grid-template-columns: minmax(104px, 0.9fr) minmax(0, 1.1fr);
      gap: 6px;
    }
  }
</style>
