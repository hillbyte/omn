<script lang="ts">
  import { onMount } from 'svelte'
  import { apiFetch, formatMoney } from '$lib/api'
  import OsmMap, { type MapPin } from '$lib/components/OsmMap.svelte'

  interface MasjidRow {
    id: string
    name: string
    slug: string
    city: string
    address: string
    lat: number
    lng: number
    verified: boolean
    tonightShortageMinor: number
    currency: string
    tonight: { confirmedPct: number; fundedPct: number } | null
  }

  let masjids = $state<MasjidRow[]>([])
  let loading = $state(true)
  let q = $state('')
  let verifiedOnly = $state(false)
  let shortageOnly = $state(false)

  async function load() {
    loading = true
    const sp = new URLSearchParams({ limit: '50' })
    if (q.trim()) sp.set('q', q.trim())
    if (verifiedOnly) sp.set('verifiedOnly', 'true')
    if (shortageOnly) sp.set('shortageOnly', 'true')
    const res = await apiFetch<MasjidRow[]>(`/v1/masjids?${sp.toString()}`)
    masjids = res.data
    loading = false
  }

  onMount(load)

  const pins = $derived<MapPin[]>(
    masjids.map((m) => ({
      id: m.id,
      name: m.name,
      slug: m.slug,
      lat: m.lat,
      lng: m.lng,
      verified: m.verified,
      subtitle:
        m.tonightShortageMinor > 0
          ? `${m.city} — ${formatMoney(m.tonightShortageMinor, m.currency)} needed tonight`
          : `${m.city} — ${m.verified ? 'Verified' : 'Pending verification'}`,
    })),
  )
</script>

<section class="section" style="border-bottom: none;">
  <div class="container">
    <div class="discover-top">
      <div>
        <h1>Discover masjids</h1>
        <p class="muted" style="margin-top: 6px;">
          OpenStreetMap locations and live tonight shortages across verified masjids.
        </p>
      </div>
    </div>

    <form
      onsubmit={(e) => {
        e.preventDefault()
        load()
      }}
      class="filter-bar"
    >
      <input
        class="input"
        style="max-width: 320px;"
        type="search"
        bind:value={q}
        placeholder="Filter by masjid or city"
      />
      <label class="check-label">
        <input type="checkbox" bind:checked={verifiedOnly} onchange={load} />
        <span>Verified only</span>
      </label>
      <label class="check-label">
        <input type="checkbox" bind:checked={shortageOnly} onchange={load} />
        <span>Has shortage tonight</span>
      </label>
      <button type="submit" class="btn btn-primary btn-sm">Apply</button>
    </form>

    <div style="margin-top: 16px; margin-bottom: 24px;">
      <OsmMap {pins} height="380px" />
    </div>

    {#if loading}
      <p class="muted">Loading masjids...</p>
    {:else}
      <div style="overflow-x: auto;">
        <table class="omn-table">
          <thead>
            <tr>
              <th>Masjid</th>
              <th>Address</th>
              <th>Verification</th>
              <th style="text-align: right;">Tonight's shortage</th>
              <th style="text-align: right;">Profile</th>
            </tr>
          </thead>
          <tbody>
            {#each masjids as m (m.id)}
              <tr>
                <td>
                  <a href="/masjid/{m.slug}" style="font-weight: 500;">{m.name}</a>
                  <div class="muted" style="font-size: 14px;">{m.city}</div>
                </td>
                <td class="muted">{m.address}</td>
                <td>
                  {#if m.verified}
                    <span class="badge badge-verified">Verified</span>
                  {:else}
                    <span class="badge">Pending</span>
                  {/if}
                </td>
                <td class="num" style="text-align: right; font-weight: 500;">
                  {m.tonightShortageMinor > 0
                    ? formatMoney(m.tonightShortageMinor, m.currency)
                    : m.tonight
                      ? 'Covered'
                      : '—'}
                </td>
                <td style="text-align: right;">
                  <a href="/masjid/{m.slug}" class="btn btn-sm">Open</a>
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
  .filter-bar {
    display: flex;
    align-items: center;
    gap: 14px;
    flex-wrap: wrap;
    margin-top: 18px;
    padding: 12px 0;
    border-top: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
  }

  .check-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
    cursor: pointer;
  }
</style>
