<script lang="ts">
  import { onMount } from 'svelte'
  import { page } from '$app/stores'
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

  interface LaunchGoodCampaignRow {
    id: string
    externalId: string
    url: string
    name: string
    tagline: string | null
    categories: string[]
    goal: { amountMinor: number; currency: string } | null
    raised: { amountMinor: number; currency: string }
    donationCount: number
    fundedPercentage: number
    daysLeft: number | null
    zakatVerified: boolean
    location: string | null
    imageUrl: string | null
    creatorName: string | null
    organization: { id: string; name: string } | null
    sourceLabel: 'LaunchGood'
  }

  let masjids = $state<MasjidRow[]>([])
  let launchGoodCampaigns = $state<LaunchGoodCampaignRow[]>([])
  let loading = $state(true)
  let errorMsg = $state('')
  let q = $state('')
  let verifiedOnly = $state(false)
  let shortageOnly = $state(false)
  let activeView = $state<'all' | 'masjids' | 'launchgood'>('all')

  async function load() {
    loading = true
    errorMsg = ''
    try {
      const sp = new URLSearchParams({ limit: '50' })
      if (q.trim()) sp.set('q', q.trim())
      if (verifiedOnly) sp.set('verifiedOnly', 'true')
      if (shortageOnly) sp.set('shortageOnly', 'true')

      const lgSp = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''

      const [masjidRes, lgRes] = await Promise.all([
        apiFetch<MasjidRow[]>(`/v1/masjids?${sp.toString()}`),
        apiFetch<LaunchGoodCampaignRow[]>(`/v1/launchgood/campaigns${lgSp}`),
      ])
      masjids = masjidRes.data
      launchGoodCampaigns = lgRes.data
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Failed to load discovery results.'
    } finally {
      loading = false
    }
  }

  onMount(() => {
    const initialQ = $page.url.searchParams.get('q') ?? ''
    if (initialQ) q = initialQ
    load()
  })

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
        <h1>Discover masjids &amp; campaigns</h1>
        <p class="muted" style="margin-top: 6px;">
          Browse verified masjids on OpenStreetMap alongside staff-curated LaunchGood campaigns.
        </p>
      </div>
      <div class="view-tabs" role="tablist" aria-label="Discovery view">
        <button
          type="button"
          role="tab"
          aria-selected={activeView === 'all'}
          class="btn btn-sm btn-pill"
          class:btn-primary={activeView === 'all'}
          onclick={() => (activeView = 'all')}
        >
          All ({masjids.length + launchGoodCampaigns.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeView === 'masjids'}
          class="btn btn-sm btn-pill"
          class:btn-primary={activeView === 'masjids'}
          onclick={() => (activeView = 'masjids')}
        >
          OMN Masjids ({masjids.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeView === 'launchgood'}
          class="btn btn-sm btn-pill"
          class:btn-primary={activeView === 'launchgood'}
          onclick={() => (activeView = 'launchgood')}
        >
          LaunchGood ({launchGoodCampaigns.length})
        </button>
      </div>
    </div>

    <form
      onsubmit={(e) => {
        e.preventDefault()
        load()
      }}
      class="filter-bar panel"
    >
      <input
        class="input"
        style="max-width: 340px;"
        type="search"
        bind:value={q}
        placeholder="Filter by masjid, city, or campaign..."
        aria-label="Filter masjids and campaigns"
      />
      <label class="check-label">
        <input type="checkbox" bind:checked={verifiedOnly} onchange={load} />
        <span>Verified masjids only</span>
      </label>
      <label class="check-label">
        <input type="checkbox" bind:checked={shortageOnly} onchange={load} />
        <span>Has shortage tonight</span>
      </label>
      <button type="submit" class="btn btn-primary btn-sm btn-pill">Apply</button>
    </form>

    {#if errorMsg}
      <div class="notice" role="alert" style="margin-top: 16px;">
        <strong>!</strong>
        <span>{errorMsg}</span>
      </div>
    {/if}

    {#if activeView !== 'launchgood'}
      <div style="margin-top: 20px; margin-bottom: 24px;">
        <OsmMap {pins} height="380px" />
      </div>

      {#if loading}
        <p class="muted">Loading masjids...</p>
      {:else if masjids.length === 0}
        <div class="panel"><p class="muted">No masjids matched your filter.</p></div>
      {:else}
        <div class="table-card">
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
                    <a href="/masjid/{m.slug}" class="row-link">{m.name}</a>
                    <div class="muted" style="font-size: 13px;">{m.city}</div>
                  </td>
                  <td class="muted">{m.address}</td>
                  <td>
                    {#if m.verified}
                      <span class="badge badge-verified">Verified</span>
                    {:else}
                      <span class="badge">Pending</span>
                    {/if}
                  </td>
                  <td class="num" style="text-align: right; font-weight: 600;">
                    {m.tonightShortageMinor > 0
                      ? formatMoney(m.tonightShortageMinor, m.currency)
                      : m.tonight
                        ? 'Covered'
                        : '—'}
                  </td>
                  <td style="text-align: right;">
                    <a href="/masjid/{m.slug}" class="btn btn-sm btn-pill">Open</a>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    {/if}

    {#if activeView !== 'masjids'}
      <div class="lg-section">
        <div class="lg-head">
          <div>
            <h2>Featured LaunchGood campaigns</h2>
            <p class="muted" style="font-size: 14px; margin-top: 4px;">
              Selected by OMN staff. Donations are completed directly on LaunchGood.com.
            </p>
          </div>
        </div>

        {#if loading}
          <p class="muted">Loading LaunchGood campaigns...</p>
        {:else if launchGoodCampaigns.length === 0}
          <div class="panel">
            <p class="muted">
              {q.trim()
                ? 'No featured LaunchGood campaigns matched that search.'
                : 'No LaunchGood campaigns are currently featured by OMN staff.'}
            </p>
          </div>
        {:else}
          <div class="lg-grid">
            {#each launchGoodCampaigns as camp (camp.id)}
              <article class="lg-card" data-testid="discover-lg-{camp.externalId}">
                <a href={camp.url} target="_blank" rel="noopener noreferrer" class="lg-img-link">
                  {#if camp.imageUrl}
                    <img class="lg-img" src={camp.imageUrl} alt="" loading="lazy" />
                  {:else}
                    <div class="lg-img-fallback">
                      <span class="lg-mark">LG</span>
                      <span>LaunchGood</span>
                    </div>
                  {/if}
                </a>
                <div class="lg-body">
                  <div class="lg-badges">
                    <span class="badge badge-launchgood">{camp.sourceLabel}</span>
                    {#if camp.zakatVerified}
                      <span class="badge badge-zakat">Zakat verified</span>
                    {/if}
                  </div>
                  <div class="lg-org">
                    <strong>{camp.organization?.name || camp.creatorName || 'LaunchGood Organizer'}</strong>
                    {#if camp.location}
                      <span class="muted">· {camp.location}</span>
                    {/if}
                  </div>
                  <h3>
                    <a href={camp.url} target="_blank" rel="noopener noreferrer">{camp.name}</a>
                  </h3>
                  <div class="lg-footer">
                    <div class="progress-track">
                      <div class="progress-fill" style="width: {Math.min(100, Math.max(0, camp.fundedPercentage))}%;"></div>
                    </div>
                    <div class="lg-metrics">
                      <span class="num">
                        <strong>{formatMoney(camp.raised.amountMinor, camp.raised.currency)}</strong>
                        {#if camp.goal}
                          <span class="muted"> of {formatMoney(camp.goal.amountMinor, camp.goal.currency)}</span>
                        {/if}
                      </span>
                      <span class="muted num">{camp.donationCount.toLocaleString()} donors</span>
                    </div>
                    <a
                      href={camp.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="btn btn-sm btn-pill"
                      style="width: 100%;"
                    >
                      Donate on LaunchGood &#8599;
                    </a>
                  </div>
                </div>
              </article>
            {/each}
          </div>
        {/if}
      </div>
    {/if}
  </div>
</section>

<style>
  .discover-top {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
  }

  .view-tabs {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .filter-bar {
    display: flex;
    align-items: center;
    gap: 14px;
    flex-wrap: wrap;
    margin-top: 18px;
    padding: 14px 16px;
  }

  .check-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
    cursor: pointer;
  }

  .table-card {
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    overflow-x: auto;
    background: var(--surface);
    box-shadow: var(--shadow-xs);
  }

  .row-link {
    font-weight: 600;
    color: var(--ink);
    text-decoration: none;
  }

  .row-link:hover {
    color: var(--pine);
    text-decoration: underline;
  }

  .lg-section {
    margin-top: 36px;
  }

  .lg-head {
    margin-bottom: 16px;
  }

  .lg-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 20px;
  }

  .lg-card {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    overflow: hidden;
    background: var(--surface);
    box-shadow: var(--shadow-sm);
  }

  .lg-img-link {
    display: block;
    text-decoration: none;
  }

  .lg-img,
  .lg-img-fallback {
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    object-fit: cover;
    border-bottom: 1px solid var(--line);
  }

  .lg-img-fallback {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    background: var(--external-soft);
    color: var(--external);
    font-size: 12px;
  }

  .lg-mark {
    font-family: var(--font-serif);
    font-size: 26px;
    letter-spacing: 0.12em;
  }

  .lg-body {
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    flex: 1;
  }

  .lg-badges {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }

  .lg-org {
    font-size: 13px;
  }

  .lg-card h3 {
    font-size: 19px;
    line-height: 1.25;
  }

  .lg-card h3 a {
    color: var(--ink);
    text-decoration: none;
  }

  .lg-card h3 a:hover {
    color: var(--pine);
  }

  .lg-footer {
    margin-top: auto;
    padding-top: 12px;
    border-top: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .lg-metrics {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    font-size: 13px;
    flex-wrap: wrap;
  }

  @media (max-width: 960px) {
    .lg-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 640px) {
    .lg-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
