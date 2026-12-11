<script lang="ts">
  import { onMount } from 'svelte'
  import { apiFetch, formatMoney } from '$lib/api'
  import NightStrip, { type NightStripDay } from '$lib/components/NightStrip.svelte'

  interface MasjidRow {
    id: string
    name: string
    slug: string
    city: string
    address: string
    verified: boolean
    status: string
    distanceKm: number | null
    tonightShortageMinor: number
    currency: string
    tonight: {
      dayNumber: number
      targetMinor: number
      confirmedMinor: number
      fundedMinor: number
      shortageMinor: number
      shortageMeals: number
      shortageWater: number
      shortageVolunteers: number
      confirmedPct: number
      fundedPct: number
    } | null
    nightStripPreview: NightStripDay[]
  }

  let masjids = $state<MasjidRow[]>([])
  let loading = $state(true)
  let error = $state('')
  let query = $state('')
  let selectedCity = $state('')
  let nearLabel = $state('')

  const cityPresets = [
    { name: 'All cities', city: '', lat: null, lng: null },
    { name: 'Bengaluru', city: 'Bengaluru', lat: 12.9716, lng: 77.5946 },
    { name: 'Hyderabad', city: 'Hyderabad', lat: 17.385, lng: 78.4867 },
    { name: 'Mumbai', city: 'Mumbai', lat: 19.076, lng: 72.8777 },
    { name: 'New Delhi', city: 'Delhi', lat: 28.6139, lng: 77.209 },
    { name: 'Lucknow', city: 'Lucknow', lat: 26.8467, lng: 80.9462 },
  ]

  async function loadMasjids(params: { q?: string; city?: string; lat?: number; lng?: number } = {}) {
    loading = true
    error = ''
    try {
      const sp = new URLSearchParams({ limit: '20' })
      if (params.q) sp.set('q', params.q)
      if (params.city) sp.set('city', params.city)
      if (params.lat !== undefined && params.lng !== undefined) {
        sp.set('lat', String(params.lat))
        sp.set('lng', String(params.lng))
      }
      const res = await apiFetch<MasjidRow[]>(`/v1/masjids?${sp.toString()}`)
      masjids = res.data
    } catch (err) {
      error = err instanceof Error ? err.message : 'Failed to load masjids.'
    } finally {
      loading = false
    }
  }

  function handleSearch(e: SubmitEvent) {
    e.preventDefault()
    loadMasjids({ q: query.trim(), city: selectedCity })
  }

  function pickCity(preset: (typeof cityPresets)[number]) {
    selectedCity = preset.city
    nearLabel = preset.city ? `Filtered to ${preset.name}` : ''
    loadMasjids({
      q: query.trim(),
      city: preset.city,
      lat: preset.lat ?? undefined,
      lng: preset.lng ?? undefined,
    })
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      error = 'Browser location is unavailable. Choose a city preset instead.'
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        selectedCity = ''
        nearLabel = `Near you (${pos.coords.latitude.toFixed(2)}, ${pos.coords.longitude.toFixed(2)})`
        loadMasjids({ q: query.trim(), lat: pos.coords.latitude, lng: pos.coords.longitude })
      },
      () => {
        error = 'Location permission declined. Choose a city preset below.'
      },
    )
  }

  onMount(() => {
    loadMasjids()
  })

  const totalTonightShortage = $derived(
    masjids.reduce((acc, m) => acc + (m.tonightShortageMinor || 0), 0),
  )
  const verifiedCount = $derived(masjids.filter((m) => m.verified).length)
</script>

<section class="section">
  <div class="container">
    <div class="hero-grid">
      <div>
        <h1>Verified masjids, prayer times, and what is still needed tonight.</h1>
        <p class="muted" style="margin-top: 12px; font-size: 16px;">
          Find a verified masjid near you, check tonight's iftar shortage, and cover a gap directly.
          Open Masjid Network never holds money — a gap is marked covered only after the masjid
          confirms receipt.
        </p>

        <form onsubmit={handleSearch} class="search-bar">
          <input
            class="input"
            type="search"
            bind:value={query}
            placeholder="Search by masjid name, area, or city"
            aria-label="Search masjids"
          />
          <button type="submit" class="btn btn-primary">Search</button>
          <button type="button" class="btn" onclick={useMyLocation}>Near me</button>
          <a href="/discover" class="btn">Open map</a>
        </form>

        <div class="city-row">
          {#each cityPresets as preset}
            <button
              type="button"
              class="btn btn-sm"
              class:btn-primary={selectedCity === preset.city && !nearLabel.startsWith('Near you')}
              onclick={() => pickCity(preset)}
            >
              {preset.name}
            </button>
          {/each}
        </div>
      </div>

      <div class="panel stats-panel">
        <div class="stat-row">
          <span class="muted">Tonight's open shortage</span>
          <strong class="num" style="font-size: 24px; font-family: var(--font-serif);">
            {formatMoney(totalTonightShortage, 'INR')}
          </strong>
        </div>
        <div class="stat-row">
          <span class="muted">Verified masjids listed</span>
          <strong class="num">{verifiedCount}</strong>
        </div>
        <div class="stat-row" style="border-bottom: none; padding-bottom: 0;">
          <span class="muted">Settlement</span>
          <span>Direct to masjid</span>
        </div>
      </div>
    </div>
  </div>
</section>

<section class="section" style="border-bottom: none;">
  <div class="container">
    <div class="list-header">
      <div>
        <h2>Ranked by tonight's shortage</h2>
        <p class="muted" style="font-size: 14px; margin-top: 4px;">
          {nearLabel || 'Masjids with the largest remaining need tonight appear first.'}
        </p>
      </div>
      <a href="/dashboard" class="btn btn-sm">Register a masjid</a>
    </div>

    {#if error}
      <div class="notice" style="margin-bottom: 16px;">
        <strong>[!]</strong>
        <span>{error}</span>
      </div>
    {/if}

    {#if loading}
      <p class="muted">Loading masjids...</p>
    {:else if masjids.length === 0}
      <div class="panel">
        <p>No masjids matched your filter.</p>
      </div>
    {:else}
      <div class="table-wrap">
        <table class="omn-table">
          <thead>
            <tr>
              <th>Masjid</th>
              <th>Status</th>
              <th>30-night strip</th>
              <th style="text-align: right;">Tonight remaining</th>
              <th style="text-align: right;">Action</th>
            </tr>
          </thead>
          <tbody>
            {#each masjids as m (m.id)}
              <tr>
                <td>
                  <a href="/masjid/{m.slug}" style="font-weight: 500; font-size: 16px;">
                    {m.name}
                  </a>
                  <div class="muted" style="font-size: 14px; margin-top: 2px;">
                    {m.city}
                    {#if m.distanceKm !== null}
                      · <span class="num">{m.distanceKm} km away</span>
                    {/if}
                  </div>
                </td>
                <td>
                  {#if m.verified}
                    <span class="badge badge-verified">Verified</span>
                  {:else}
                    <span class="badge">Pending review</span>
                  {/if}
                </td>
                <td>
                  {#if m.nightStripPreview.length > 0}
                    <NightStrip days={m.nightStripPreview} compact={true} currency={m.currency} />
                  {:else}
                    <span class="muted">No active iftar fund</span>
                  {/if}
                </td>
                <td style="text-align: right;">
                  {#if m.tonight}
                    <div class="num" style="font-weight: 600;">
                      {#if m.tonightShortageMinor > 0}
                        {formatMoney(m.tonightShortageMinor, m.currency)}
                      {:else}
                        Covered
                      {/if}
                    </div>
                    <div class="muted num" style="font-size: 14px;">
                      {m.tonight.confirmedPct}% confirmed · {m.tonight.fundedPct}% funded
                    </div>
                  {:else}
                    <span class="muted">—</span>
                  {/if}
                </td>
                <td style="text-align: right;">
                  <a href="/masjid/{m.slug}" class="btn btn-sm" class:btn-primary={m.tonightShortageMinor > 0}>
                    {m.tonightShortageMinor > 0 ? 'Cover tonight' : 'View profile'}
                  </a>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </div>
</section>

<style>
  .hero-grid {
    display: grid;
    grid-template-columns: 1fr 300px;
    gap: 32px;
    align-items: start;
  }

  .search-bar {
    display: flex;
    gap: 8px;
    margin-top: 20px;
    flex-wrap: wrap;
  }

  .search-bar .input {
    flex: 1;
    min-width: 220px;
  }

  .city-row {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    margin-top: 12px;
  }

  .stats-panel {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .stat-row {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--line);
    font-size: 14px;
  }

  .list-header {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 16px;
    flex-wrap: wrap;
  }

  .table-wrap {
    overflow-x: auto;
  }

  @media (max-width: 860px) {
    .hero-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
