<script lang="ts">
  import { onMount } from 'svelte'
  import { apiFetch, formatMoney } from '$lib/api'
  import NightStrip, { type NightStripDay } from '$lib/components/NightStrip.svelte'
  import Mascot from '$lib/components/Mascot.svelte'

  interface MasjidRow {
    id: string
    name: string
    slug: string
    city: string
    verified: boolean
    distanceKm: number | null
    tonightShortageMinor: number
    currency: string
    tonight: {
      dayNumber: number
      confirmedPct: number
      fundedPct: number
    } | null
    nightStripPreview: NightStripDay[]
  }

  interface CommunityEventRow {
    id: string
    type: string
    title: string
    description: string | null
    goalMinor: number
    currency: string
    masjidName: string
    masjidSlug: string
    masjidCity: string
    verified: boolean
    imageUrl: string | null
  }

  interface LaunchGoodCampaignRow {
    id: string
    externalId: string
    slug: string
    url: string
    name: string
    tagline: string | null
    status: string
    categories: string[]
    goal: { amountMinor: number; currency: string } | null
    raised: { amountMinor: number; currency: string }
    donationCount: number
    fundedPercentage: number
    daysLeft: number | null
    zakatEligible: boolean
    zakatVerified: boolean
    country: string | null
    location: string | null
    imageUrl: string | null
    creatorName: string | null
    organization: { id: string; name: string } | null
    source: 'launchgood'
    sourceLabel: 'LaunchGood'
    donationFlow: 'external'
  }

  let masjids = $state<MasjidRow[]>([])
  let feed = $state<CommunityEventRow[]>([])
  let launchGoodCampaigns = $state<LaunchGoodCampaignRow[]>([])
  let feedFilter = $state<string>('all')
  let loading = $state(true)
  let feedLoading = $state(true)
  let feedError = $state('')
  let lgError = $state('')
  let error = $state('')
  let query = $state('')
  let selectedCity = $state('')

  const cityPresets = [
    { name: 'All cities', city: '', lat: null, lng: null },
    { name: 'Bengaluru', city: 'Bengaluru', lat: 12.9716, lng: 77.5946 },
    { name: 'Hyderabad', city: 'Hyderabad', lat: 17.385, lng: 78.4867 },
    { name: 'Mumbai', city: 'Mumbai', lat: 19.076, lng: 72.8777 },
    { name: 'New Delhi', city: 'Delhi', lat: 28.6139, lng: 77.209 },
    { name: 'Lucknow', city: 'Lucknow', lat: 26.8467, lng: 80.9462 },
  ]

  const eventTypeLabel: Record<string, string> = {
    urgent_need: 'Masjid need',
    iftar_fund: 'Iftar fund',
    fundraiser: 'Fundraiser',
    community: 'Community event',
    volunteer_drive: 'Volunteer drive',
  }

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

  async function loadDiscovery(filter = 'all') {
    feedFilter = filter
    feedLoading = true
    feedError = ''
    lgError = ''

    const wantsOmn = filter !== 'launchgood'
    const wantsLg = filter === 'all' || filter === 'launchgood'
    const omnTypeParam =
      filter === 'all' || filter === 'omn' || filter === 'launchgood'
        ? ''
        : `?type=${encodeURIComponent(filter)}`

    const [omnResult, lgResult] = await Promise.allSettled([
      wantsOmn ? apiFetch<CommunityEventRow[]>(`/v1/events${omnTypeParam}`) : Promise.resolve({ data: [] as CommunityEventRow[] }),
      wantsLg ? apiFetch<LaunchGoodCampaignRow[]>('/v1/launchgood/campaigns') : Promise.resolve({ data: [] as LaunchGoodCampaignRow[] }),
    ])

    if (omnResult.status === 'fulfilled') {
      feed = omnResult.value.data
    } else {
      feed = []
      feedError =
        omnResult.reason instanceof Error
          ? omnResult.reason.message
          : 'Could not load OMN community posts.'
    }

    if (lgResult.status === 'fulfilled') {
      launchGoodCampaigns = lgResult.value.data
    } else {
      launchGoodCampaigns = []
      lgError =
        lgResult.reason instanceof Error
          ? lgResult.reason.message
          : 'Could not load featured LaunchGood campaigns.'
    }

    feedLoading = false
  }

  function handleSearch(e: SubmitEvent) {
    e.preventDefault()
    loadMasjids({ q: query.trim(), city: selectedCity })
  }

  function pickCity(preset: (typeof cityPresets)[number]) {
    selectedCity = preset.city
    loadMasjids({
      q: query.trim(),
      city: preset.city,
      lat: preset.lat ?? undefined,
      lng: preset.lng ?? undefined,
    })
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      error = 'Location unavailable. Select a city.'
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        selectedCity = ''
        loadMasjids({ q: query.trim(), lat: pos.coords.latitude, lng: pos.coords.longitude })
      },
      () => {
        error = 'Location declined. Select a city.'
      },
    )
  }

  onMount(() => {
    loadMasjids()
    loadDiscovery('all')
  })

  const totalTonightShortage = $derived(
    masjids.reduce((acc, m) => acc + (m.tonightShortageMinor || 0), 0),
  )
  const verifiedMasjidCount = $derived(masjids.filter((m) => m.verified).length)
  const totalVisibleCampaigns = $derived(feed.length + launchGoodCampaigns.length)
</script>

<!-- Editorial Hero -->
<section class="hero-band">
  <div class="container hero-grid">
    <div class="hero-left">
      <div class="hero-kicker">
        <span class="badge badge-omn">Verified community giving</span>
      </div>
      <h1>
        Support verified masjids &amp; <span class="accent-pine">trusted</span> campaigns.
      </h1>
      <p class="hero-blurb">
        Cover tonight’s Ramadan iftar gaps, local masjid repairs, and community drives directly to verified trusts — alongside staff-curated LaunchGood campaigns.
      </p>

      <div class="hero-actions">
        <a href="#campaigns" class="btn btn-primary btn-pill">Explore campaigns</a>
        <a href="#shortages" class="btn btn-pill">Cover tonight's gap</a>
        <a href="/discover" class="btn btn-pill">Open map</a>
      </div>

      <div class="hero-stats">
        <div class="stat-item">
          <span class="stat-value num">{formatMoney(totalTonightShortage, 'INR')}</span>
          <span class="stat-label">Tonight's open masjid gap</span>
        </div>
        <div class="stat-item">
          <span class="stat-value num">{verifiedMasjidCount}</span>
          <span class="stat-label">Verified masjids listed</span>
        </div>
        <div class="stat-item">
          <span class="stat-value">Direct &amp; transparent</span>
          <span class="stat-label">OMN never holds donor funds</span>
        </div>
      </div>
    </div>

    <div class="hero-right">
      <div class="hero-visual-card">
        <div class="hero-mascot-wrap">
          <Mascot variant="hero" size={184} />
        </div>
        <div class="hero-visual-copy">
          <strong>Renew your intention.</strong>
          <p class="muted">
            Give quietly, sincerely, for the sake of Allah alone. Every OMN masjid claim is confirmed directly by the masjid committee.
          </p>
          <a href="/dashboard" class="hero-manager-link">Masjid manager? Post a need or register &rarr;</a>
        </div>
      </div>
    </div>
  </div>
</section>

<!-- Combined Campaign & Community Discovery (OMN Direct + Admin-Curated LaunchGood) -->
<section id="campaigns" class="section">
  <div class="container">
    <div class="section-top">
      <div>
        <h2>Fundraising &amp; community needs</h2>
        <p class="muted section-sub">
          OMN direct masjid needs and staff-curated LaunchGood campaigns in one place. Each card clearly shows where your donation is completed.
        </p>
      </div>
      <div class="section-actions">
        <a href="/discover" class="btn btn-sm btn-pill">Discover all</a>
        <a href="/dashboard" class="btn btn-sm btn-pill">Post a masjid need</a>
      </div>
    </div>

    <div class="chip-row" role="tablist" aria-label="Filter campaigns and needs">
      {#each [
        { id: 'all', label: 'All' },
        { id: 'omn', label: 'OMN Direct' },
        { id: 'launchgood', label: 'LaunchGood' },
        { id: 'urgent_need', label: 'Masjid needs' },
        { id: 'iftar_fund', label: 'Iftar funds' },
        { id: 'community', label: 'Events' },
        { id: 'volunteer_drive', label: 'Volunteers' },
      ] as tab}
        <button
          type="button"
          role="tab"
          aria-selected={feedFilter === tab.id}
          class="btn btn-sm btn-pill"
          class:btn-primary={feedFilter === tab.id}
          onclick={() => loadDiscovery(tab.id)}
        >
          {tab.label}
        </button>
      {/each}
    </div>

    {#if feedError}
      <div class="notice" role="alert" style="margin-bottom: 14px;">
        <strong>!</strong>
        <span>{feedError}</span>
        <button class="btn btn-sm" type="button" onclick={() => loadDiscovery(feedFilter)}>Retry</button>
      </div>
    {/if}

    {#if lgError}
      <div class="notice" role="alert" style="margin-bottom: 14px;">
        <strong>!</strong>
        <span>{lgError}</span>
      </div>
    {/if}

    {#if feedLoading}
      <div class="feed-grid" aria-label="Loading campaigns and community posts">
        {#each [1, 2, 3] as _}
          <div class="feed-skeleton" aria-hidden="true"></div>
        {/each}
      </div>
    {:else if totalVisibleCampaigns === 0}
      <div class="panel empty-state">
        <h3>No active campaigns in this view</h3>
        <p class="muted">
          {#if feedFilter === 'launchgood'}
            OMN staff haven't featured any LaunchGood campaigns yet. Browse OMN direct masjid needs or check back soon.
          {:else}
            No active posts in this category yet. Try viewing all campaigns.
          {/if}
        </p>
        {#if feedFilter !== 'all'}
          <button type="button" class="btn btn-sm btn-pill" onclick={() => loadDiscovery('all')}>Show all</button>
        {/if}
      </div>
    {:else}
      <div class="feed-grid">
        {#each feed as item (item.id)}
          <article class="feed-card" data-testid="community-post-{item.id}">
            <a href="/events/{item.id}" class="card-image-link" aria-label="View {item.title}">
              {#if item.imageUrl}
                <img class="card-image" src={item.imageUrl} alt="" loading="lazy" />
              {:else}
                <div class="image-fallback" aria-label="No image provided">
                  <span class="fallback-mark">OMN</span>
                  <span>{eventTypeLabel[item.type] ?? 'Community post'}</span>
                </div>
              {/if}
            </a>
            <div class="card-content">
              <div class="card-badges">
                <span class="badge badge-omn">OMN Direct</span>
                <span class="badge">{eventTypeLabel[item.type] ?? item.type}</span>
              </div>

              <div class="card-org">
                <a href="/masjid/{item.masjidSlug}" class="org-link">{item.masjidName}</a>
                <span class="muted">· {item.masjidCity}</span>
              </div>

              <h3><a href="/events/{item.id}">{item.title}</a></h3>

              {#if item.description}
                <p class="muted card-description">
                  {item.description.slice(0, 125)}{item.description.length > 125 ? '…' : ''}
                </p>
              {/if}

              <div class="card-bottom">
                <div class="card-metric-row">
                  <span class="num card-amount">
                    {item.goalMinor > 0 ? formatMoney(item.goalMinor, item.currency) : 'Open target'}
                  </span>
                  <span class="muted card-flow-hint">Direct to masjid</span>
                </div>
                <a class="btn btn-primary btn-sm btn-pill card-cta" href="/events/{item.id}">
                  Open &amp; give directly
                </a>
              </div>
            </div>
          </article>
        {/each}

        {#each launchGoodCampaigns as camp (camp.id)}
          <article class="feed-card" data-testid="launchgood-campaign-{camp.externalId}">
            <a
              href={camp.url}
              target="_blank"
              rel="noopener noreferrer"
              class="card-image-link"
              aria-label="Open {camp.name} on LaunchGood"
            >
              {#if camp.imageUrl}
                <img class="card-image" src={camp.imageUrl} alt="" loading="lazy" />
              {:else}
                <div class="image-fallback image-fallback-lg" aria-label="LaunchGood campaign">
                  <span class="fallback-mark">LG</span>
                  <span>Featured on LaunchGood</span>
                </div>
              {/if}
            </a>
            <div class="card-content">
              <div class="card-badges">
                <span class="badge badge-launchgood">{camp.sourceLabel}</span>
                {#if camp.zakatVerified}
                  <span class="badge badge-zakat">Zakat verified</span>
                {:else if camp.categories[0]}
                  <span class="badge">{camp.categories[0].replaceAll('-', ' ')}</span>
                {/if}
              </div>

              <div class="card-org">
                <span class="org-name">{camp.organization?.name || camp.creatorName || 'LaunchGood Organizer'}</span>
                {#if camp.location}
                  <span class="muted">· {camp.location}</span>
                {/if}
              </div>

              <h3>
                <a href={camp.url} target="_blank" rel="noopener noreferrer">{camp.name}</a>
              </h3>

              {#if camp.tagline}
                <p class="muted card-description">
                  {camp.tagline.slice(0, 125)}{camp.tagline.length > 125 ? '…' : ''}
                </p>
              {/if}

              <div class="card-bottom">
                <div class="progress-track" aria-label="{camp.fundedPercentage}% funded">
                  <div class="progress-fill" style="width: {Math.min(100, Math.max(0, camp.fundedPercentage))}%;"></div>
                </div>
                <div class="card-metric-row">
                  <span class="num card-amount">
                    {formatMoney(camp.raised.amountMinor, camp.raised.currency)}
                    {#if camp.goal}
                      <span class="muted" style="font-weight: 400;">
                        of {formatMoney(camp.goal.amountMinor, camp.goal.currency)}
                      </span>
                    {/if}
                  </span>
                  <span class="muted num card-flow-hint">
                    {camp.donationCount.toLocaleString()} donors{#if camp.daysLeft !== null} · {camp.daysLeft}d left{/if}
                  </span>
                </div>
                <a
                  class="btn btn-sm btn-pill card-cta"
                  href={camp.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Donate on LaunchGood &#8599;
                </a>
              </div>
            </div>
          </article>
        {/each}
      </div>

      {#if launchGoodCampaigns.length > 0}
        <p class="muted source-footnote">
          Donations to LaunchGood-labeled campaigns are completed on LaunchGood.com and are tracked separately from OMN direct masjid claims.
        </p>
      {/if}
    {/if}
  </div>
</section>

<!-- Masjids Ranked by Tonight's Shortage -->
<section id="shortages" class="section" style="border-bottom: none;">
  <div class="container">
    <div class="section-top">
      <div>
        <h2>Masjids near you</h2>
        <p class="muted section-sub">
          Ranked by tonight's remaining Ramadan iftar need. Click any masjid to inspect its 30-night strip and cover a gap directly.
        </p>
      </div>

      <form onsubmit={handleSearch} class="search-inline">
        <input
          class="input"
          style="width: 240px;"
          type="search"
          bind:value={query}
          placeholder="Search masjid or city"
          aria-label="Search masjids"
        />
        <button type="submit" class="btn btn-primary btn-sm btn-pill">Search</button>
        <button type="button" class="btn btn-sm btn-pill" onclick={useMyLocation}>Near me</button>
      </form>
    </div>

    <div class="chip-row">
      {#each cityPresets as preset}
        <button
          type="button"
          class="btn btn-sm btn-pill"
          class:btn-primary={selectedCity === preset.city}
          onclick={() => pickCity(preset)}
        >
          {preset.name}
        </button>
      {/each}
    </div>

    {#if error}
      <div class="notice" style="margin-bottom: 16px;">
        <strong>!</strong>
        <span>{error}</span>
      </div>
    {/if}

    {#if loading}
      <p class="muted">Loading masjids...</p>
    {:else if masjids.length === 0}
      <div class="panel"><p class="muted">No masjids found for that filter.</p></div>
    {:else}
      <div class="table-card">
        <table class="omn-table">
          <thead>
            <tr>
              <th>Masjid</th>
              <th>Status</th>
              <th>30-night strip</th>
              <th style="text-align: right;">Tonight</th>
              <th style="text-align: right;">Action</th>
            </tr>
          </thead>
          <tbody>
            {#each masjids as m (m.id)}
              <tr>
                <td>
                  <a href="/masjid/{m.slug}" class="masjid-name-link">
                    {m.name}
                  </a>
                  <div class="muted" style="font-size: 13px; margin-top: 2px;">
                    {m.city}
                    {#if m.distanceKm !== null}
                      · <span class="num">{m.distanceKm} km</span>
                    {/if}
                  </div>
                </td>
                <td>
                  {#if m.verified}
                    <span class="badge badge-verified">Verified</span>
                  {:else}
                    <span class="badge">Pending</span>
                  {/if}
                </td>
                <td>
                  {#if m.nightStripPreview.length > 0}
                    <NightStrip days={m.nightStripPreview} compact={true} currency={m.currency} />
                  {:else}
                    <span class="muted">—</span>
                  {/if}
                </td>
                <td style="text-align: right;">
                  {#if m.tonight}
                    <div class="num" style="font-weight: 600;">
                      {m.tonightShortageMinor > 0
                        ? formatMoney(m.tonightShortageMinor, m.currency)
                        : 'Covered'}
                    </div>
                    <div class="muted num" style="font-size: 12px;">
                      {m.tonight.confirmedPct}% confirmed
                    </div>
                  {:else}
                    <span class="muted">—</span>
                  {/if}
                </td>
                <td style="text-align: right;">
                  <a
                    href="/masjid/{m.slug}"
                    class="btn btn-sm btn-pill"
                    class:btn-primary={m.tonightShortageMinor > 0}
                  >
                    {m.tonightShortageMinor > 0 ? 'Cover gap' : 'Open'}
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
  .hero-band {
    background: var(--surface);
    border-bottom: 1px solid var(--line);
    padding: 44px 0 40px;
  }

  .hero-grid {
    display: grid;
    grid-template-columns: 1.25fr 0.75fr;
    gap: 36px;
    align-items: center;
  }

  .hero-kicker {
    margin-bottom: 14px;
  }

  .hero-left h1 {
    font-size: 46px;
    line-height: 1.08;
    font-weight: 600;
    letter-spacing: -0.02em;
  }

  .hero-blurb {
    margin-top: 16px;
    font-size: 16px;
    line-height: 1.6;
    color: var(--ink-muted);
    max-width: 54ch;
  }

  .hero-actions {
    display: flex;
    gap: 10px;
    margin-top: 24px;
    flex-wrap: wrap;
  }

  .hero-stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
    margin-top: 28px;
    padding-top: 22px;
    border-top: 1px solid var(--line);
  }

  .stat-item {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .stat-value {
    font-size: 18px;
    font-weight: 600;
    color: var(--ink);
  }

  .stat-label {
    font-size: 12px;
    color: var(--ink-muted);
  }

  .hero-visual-card {
    background: var(--pine-soft);
    border: 1px solid var(--pine-mid);
    border-radius: var(--radius-lg);
    padding: 22px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .hero-mascot-wrap {
    display: flex;
    justify-content: center;
    align-items: center;
    line-height: 0;
  }

  .hero-visual-copy {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    padding: 16px;
    font-size: 14px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .hero-manager-link {
    margin-top: 6px;
    font-size: 13px;
    font-weight: 600;
    text-decoration: none;
  }

  .hero-manager-link:hover {
    text-decoration: underline;
  }

  .section-top {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
  }

  .section-sub {
    font-size: 14px;
    margin-top: 6px;
  }

  .section-actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .search-inline {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .chip-row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin: 18px 0 22px;
  }

  .feed-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 20px;
  }

  .feed-card {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    min-width: 0;
    background: var(--surface);
    overflow: hidden;
    box-shadow: var(--shadow-sm);
    transition: transform 160ms ease, box-shadow 160ms ease, border-color 160ms ease;
  }

  .feed-card:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-md);
    border-color: var(--line-strong);
  }

  .card-image-link {
    display: block;
    color: var(--ink);
    text-decoration: none;
    overflow: hidden;
  }

  .card-image,
  .image-fallback {
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    object-fit: cover;
    border-bottom: 1px solid var(--line);
  }

  .image-fallback {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
    gap: 6px;
    background: var(--pine-soft);
    color: var(--pine);
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.03em;
  }

  .image-fallback-lg {
    background: var(--external-soft);
    color: var(--external);
  }

  .fallback-mark {
    font-family: var(--font-serif);
    font-size: 28px;
    letter-spacing: 0.14em;
  }

  .card-content {
    padding: 18px;
    display: flex;
    flex-direction: column;
    flex: 1;
    gap: 10px;
  }

  .card-badges {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .card-org {
    font-size: 13px;
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
  }

  .org-link {
    font-weight: 600;
    color: var(--ink);
    text-decoration: none;
  }

  .org-link:hover {
    color: var(--pine);
    text-decoration: underline;
  }

  .org-name {
    font-weight: 600;
    color: var(--ink);
  }

  .feed-card h3 {
    font-size: 20px;
    line-height: 1.25;
  }

  .feed-card h3 a {
    color: var(--ink);
    text-decoration: none;
  }

  .feed-card h3 a:hover {
    color: var(--pine);
  }

  .card-description {
    font-size: 14px;
    line-height: 1.5;
  }

  .card-bottom {
    margin-top: auto;
    padding-top: 12px;
    border-top: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .card-metric-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .card-amount {
    font-size: 14px;
    font-weight: 600;
    color: var(--ink);
  }

  .card-flow-hint {
    font-size: 12px;
  }

  .card-cta {
    width: 100%;
  }

  .source-footnote {
    margin-top: 16px;
    font-size: 13px;
  }

  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    padding: 28px;
  }

  .feed-skeleton {
    min-height: 320px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--surface-muted);
  }

  .table-card {
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    overflow-x: auto;
    background: var(--surface);
    box-shadow: var(--shadow-xs);
  }

  .masjid-name-link {
    font-weight: 600;
    font-size: 15px;
    color: var(--ink);
    text-decoration: none;
  }

  .masjid-name-link:hover {
    color: var(--pine);
    text-decoration: underline;
  }

  @media (max-width: 980px) {
    .hero-grid {
      grid-template-columns: 1fr;
    }
    .feed-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 680px) {
    .hero-left h1 {
      font-size: 34px;
    }
    .hero-stats {
      grid-template-columns: 1fr;
      gap: 12px;
    }
    .feed-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
