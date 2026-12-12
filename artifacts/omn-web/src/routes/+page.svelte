<script lang="ts">
  import { onMount } from 'svelte'
  import { apiFetch, formatMoney } from '$lib/api'
  import Mascot from '$lib/components/Mascot.svelte'
  import NightStrip, { type NightStripDay } from '$lib/components/NightStrip.svelte'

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
    funding: {
      goalMinor: number
      currency: string
      confirmedMinor: number
      pendingMinor: number
      fundedPercentage: number
    } | null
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
  let locationBusy = $state(false)
  let locationStatus = $state('')
  let nearbyMode = $state<'device' | 'city' | null>(null)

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
    nearbyMode = null
    locationStatus = ''
    loadMasjids({ q: query.trim(), city: selectedCity })
  }

  function pickCity(preset: (typeof cityPresets)[number]) {
    selectedCity = preset.city
    nearbyMode = preset.lat !== null && preset.lng !== null ? 'city' : null
    locationStatus = ''
    loadMasjids({
      q: query.trim(),
      city: preset.city,
      lat: preset.lat ?? undefined,
      lng: preset.lng ?? undefined,
    })
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      nearbyMode = null
      locationStatus = 'Location is unavailable in this browser. Search for a masjid or choose a city below.'
      document.getElementById('shortages')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
    locationBusy = true
    locationStatus = ''
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        selectedCity = ''
        nearbyMode = 'device'
        await loadMasjids({ q: query.trim(), lat: pos.coords.latitude, lng: pos.coords.longitude })
        locationBusy = false
        locationStatus = error
          ? 'Nearby results could not load. Search for a masjid or choose a city below.'
          : 'Sorted by distance for this search. Your location is not saved to your profile.'
        document.getElementById('shortages')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      },
      (positionError) => {
        locationBusy = false
        nearbyMode = null
        locationStatus =
          positionError.code === positionError.PERMISSION_DENIED
            ? 'Location permission was declined. Search for a masjid or choose a city below.'
            : 'We could not get your location. Search for a masjid or choose a city below.'
        document.getElementById('shortages')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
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

<!-- Full-bleed Photographic Hero Banner -->
<section class="hero-banner">
  <img
    src="/images/home-banner.jpg"
    alt="Masjid courtyard illuminated at dusk during community iftar gathering"
    class="hero-banner-img"
    fetchpriority="high"
    width="1440"
    height="640"
  />
  <div class="hero-banner-scrim" aria-hidden="true"></div>

  <div class="container hero-banner-content">
    <div class="hero-copy">
      <h1>Support verified masjids and trusted campaigns.</h1>
      <p class="hero-lead">
        Cover tonight’s Ramadan iftar gaps and local masjid needs directly, alongside staff-curated LaunchGood campaigns.
      </p>

      <div class="hero-actions">
        <button type="button" class="btn btn-primary btn-pill nearby-hero-button" onclick={useMyLocation} disabled={locationBusy}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
            <circle cx="12" cy="10" r="2.5" />
          </svg>
          {locationBusy ? 'Finding nearby masjids…' : 'Find a masjid near me'}
        </button>
        <a href="#shortages" class="btn btn-banner-ghost btn-pill">Cover tonight’s gap</a>
        <a href="#shortages" class="hero-map-link">Search by city</a>
      </div>
    </div>
  </div>
</section>

<!-- Live Impact & Direct Giving Bar -->
<section class="impact-strip" aria-label="Network summary">
  <div class="container impact-grid">
    <div class="impact-item">
      <span class="impact-value num">{formatMoney(totalTonightShortage, 'INR')}</span>
      <span class="impact-label">Tonight’s open masjid gap</span>
    </div>
    <div class="impact-item">
      <span class="impact-value num">{verifiedMasjidCount}</span>
      <span class="impact-label">Verified masjids listed</span>
    </div>
    <div class="impact-item">
      <span class="impact-value">Direct to verified trusts</span>
      <span class="impact-label">OMN never holds donor funds</span>
    </div>
    <div class="impact-cta">
      <span class="impact-label">Masjid committee member?</span>
      <a href="/dashboard" class="impact-link">Register or post a need</a>
    </div>
  </div>
</section>

<section class="section trust-section" aria-labelledby="trust-title">
  <div class="container">
    <div class="trust-heading">
      <Mascot variant="badge" size={42} />
      <div>
        <h2 id="trust-title">Clear verification. Direct giving.</h2>
        <p class="muted section-sub">Know what OMN checks, where money goes, and when progress changes.</p>
      </div>
    </div>
    <div class="trust-grid">
      <article class="trust-card">
        <h3>What “verified” means</h3>
        <p>OMN staff review the masjid details and submitted evidence, including approved payment information, before marking a profile verified.</p>
        <p class="muted">Verification is a review of submitted information, not a guarantee of fundraising outcomes.</p>
      </article>
      <article class="trust-card">
        <h3>Money goes to the masjid</h3>
        <p>Donors send funds using the masjid’s approved payment method. OMN does not process or hold donor funds.</p>
        <p class="muted">Giving pauses while changed payment details are reviewed.</p>
      </article>
      <article class="trust-card">
        <h3>Masjid confirms receipt</h3>
        <p>Donors can report a transfer with its payment reference. An authorized masjid member checks it and confirms receipt.</p>
        <p class="muted">Pending reports stay separate; only confirmed transfers count as raised.</p>
      </article>
    </div>
    <a class="trust-link" href="/legal">Read OMN’s trust and privacy details</a>
  </div>
</section>

<!-- Combined Campaign & Community Discovery (OMN Direct + Admin-Curated LaunchGood) -->
<section id="campaigns" class="section">
  <div class="container">
    <div class="section-top">
      <div>
        <h2>Fundraising &amp; community needs</h2>
        <p class="muted section-sub">
          OMN direct masjid needs and staff-curated LaunchGood campaigns in one place. Each card shows where your donation is completed.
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
      <div class="notice notice-spaced" role="alert">
        <strong>Notice</strong>
        <span>{feedError}</span>
        <button class="btn btn-sm btn-pill" type="button" onclick={() => loadDiscovery(feedFilter)}>Retry</button>
      </div>
    {/if}

    {#if lgError}
      <div class="notice notice-spaced" role="alert">
        <strong>Notice</strong>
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
        <Mascot variant="badge" size={40} />
        <h3>No active campaigns in this view</h3>
        <p class="muted">
          {#if feedFilter === 'launchgood'}
            OMN staff haven’t featured any LaunchGood campaigns yet. Browse OMN direct masjid needs or check back soon.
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
                  <Mascot variant="badge" size={46} />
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
                <span class="muted">{item.masjidCity}</span>
              </div>

              <h3><a href="/events/{item.id}">{item.title}</a></h3>

              {#if item.description}
                <p class="muted card-description">
                  {item.description.slice(0, 125)}{item.description.length > 125 ? '…' : ''}
                </p>
              {/if}

              {#if item.funding && item.funding.goalMinor > 0}
                <div class="event-funding">
                  <div
                    class="progress-track"
                    role="progressbar"
                    aria-label="{item.funding.fundedPercentage}% of target confirmed"
                    aria-valuenow={item.funding.fundedPercentage}
                    aria-valuemin="0"
                    aria-valuemax="100"
                  >
                    <div class="progress-fill" style="width: {Math.min(100, Math.max(0, item.funding.fundedPercentage))}%;"></div>
                  </div>
                  <div class="card-metric-row">
                    <span class="num card-amount">{formatMoney(item.funding.confirmedMinor, item.funding.currency)} raised</span>
                    <span class="muted card-flow-hint">of {formatMoney(item.funding.goalMinor, item.funding.currency)}</span>
                  </div>
                  {#if item.funding.pendingMinor > 0}
                    <p class="muted pending-funding">{formatMoney(item.funding.pendingMinor, item.funding.currency)} awaiting masjid confirmation</p>
                  {/if}
                </div>
              {/if}

              <div class="card-bottom">
                <div class="card-metric-row">
                  <span class="num card-amount">
                    {item.goalMinor > 0 ? `Target ${formatMoney(item.goalMinor, item.currency)}` : 'Open target'}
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
                  <span class="muted">{camp.location}</span>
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
                      <span class="muted card-goal">
                        of {formatMoney(camp.goal.amountMinor, camp.goal.currency)}
                      </span>
                    {/if}
                  </span>
                  <span class="muted num card-flow-hint">
                    {camp.donationCount.toLocaleString()} donors{#if camp.daysLeft !== null}, {camp.daysLeft}d left{/if}
                  </span>
                </div>
                <a
                  class="btn btn-sm btn-pill card-cta"
                  href={camp.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span>Donate on LaunchGood</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                    <path d="M7 17 17 7M7 7h10v10" />
                  </svg>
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
<section id="shortages" class="section shortages-section">
  <div class="container">
    <div class="section-top">
      <div>
        <h2>{nearbyMode === 'device' ? 'Masjids near you' : 'Find a masjid'}</h2>
        <p class="muted section-sub">
          {nearbyMode === 'device'
            ? 'Sorted by distance from your current location. Open a masjid to review its profile and community needs.'
            : 'Search by masjid or city, choose a city, or use your location to sort nearby results.'}
        </p>
      </div>

      <form onsubmit={handleSearch} class="search-inline">
        <input
          class="input search-input"
          type="search"
          bind:value={query}
          placeholder="Search masjid or city"
          aria-label="Search masjids"
        />
        <button type="submit" class="btn btn-primary btn-sm btn-pill">Search</button>
        <button type="button" class="btn btn-sm btn-pill" onclick={useMyLocation} disabled={locationBusy}>
          {locationBusy ? 'Finding…' : 'Near me'}
        </button>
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

    {#if locationStatus}
      <p class="nearby-status" role="status">{locationStatus}</p>
    {/if}

    {#if error}
      <div class="notice notice-spaced">
        <strong>Notice</strong>
        <span>{error}</span>
      </div>
    {/if}

    {#if loading}
      <p class="muted">Loading masjids…</p>
    {:else if masjids.length === 0}
      <div class="panel empty-masjids">
        <Mascot variant="badge" size={38} />
        <p class="muted">No masjids found for that filter. Try another city or search term.</p>
      </div>
    {:else}
      <div class="table-card">
        <table class="omn-table">
          <thead>
            <tr>
              <th>Masjid</th>
              <th>Status</th>
              <th>30-night strip</th>
              <th class="col-right">Tonight</th>
              <th class="col-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {#each masjids as m (m.id)}
              <tr>
                <td>
                  <a href="/masjid/{m.slug}" class="masjid-name-link">
                    {m.name}
                  </a>
                  <div class="muted masjid-city-meta">
                    <span>{m.city}</span>
                    {#if m.distanceKm !== null}
                      <span class="num">
                        ({m.distanceKm} km{nearbyMode === 'city' ? ' from city center' : ' away'})
                      </span>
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
                    <span class="muted">None</span>
                  {/if}
                </td>
                <td class="col-right">
                  {#if m.tonight}
                    <div class="num tonight-amount">
                      {m.tonightShortageMinor > 0
                        ? formatMoney(m.tonightShortageMinor, m.currency)
                        : 'Covered'}
                    </div>
                    <div class="muted num tonight-pct">
                      {m.tonight.confirmedPct}% confirmed
                    </div>
                  {:else}
                    <span class="muted">None</span>
                  {/if}
                </td>
                <td class="col-right">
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
  .hero-banner {
    position: relative;
    min-height: 460px;
    display: flex;
    align-items: center;
    background: var(--color-banner-surface);
    overflow: hidden;
  }

  .hero-banner-img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 44%;
    z-index: 1;
  }

  .hero-banner-scrim {
    position: absolute;
    inset: 0;
    z-index: 2;
    background: linear-gradient(
      95deg,
      var(--color-banner-scrim-start) 0%,
      var(--color-banner-scrim-mid) 52%,
      var(--color-banner-scrim-end) 100%
    );
  }

  .hero-banner-content {
    position: relative;
    z-index: 3;
    padding-top: var(--space-2xl);
    padding-bottom: var(--space-2xl);
  }

  .hero-copy {
    max-width: 600px;
  }

  .hero-copy h1 {
    color: var(--color-banner-ink);
    font-size: var(--text-display);
    line-height: 1.06;
    max-width: 16ch;
    text-wrap: balance;
  }

  .hero-lead {
    margin-top: var(--space-md);
    font-size: var(--text-lead);
    line-height: 1.5;
    color: var(--color-banner-muted);
    max-width: 48ch;
  }

  .hero-actions {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    margin-top: var(--space-lg);
    flex-wrap: wrap;
  }

  .nearby-hero-button {
    min-height: 50px;
    padding-inline: var(--space-lg);
    font-size: var(--text-sm);
    font-weight: 700;
  }

  .btn-banner-ghost {
    background: transparent;
    border-color: var(--color-banner-muted);
    color: var(--color-banner-ink);
    box-shadow: none;
  }

  .btn-banner-ghost:hover:not(:disabled) {
    background: var(--color-surface);
    border-color: var(--color-surface);
    color: var(--color-ink);
  }

  .hero-map-link {
    margin-left: var(--space-xs);
    font-size: var(--text-sm);
    font-weight: 500;
    color: var(--color-banner-ink);
    text-decoration: underline;
    text-underline-offset: 4px;
    white-space: nowrap;
  }

  .hero-map-link:hover {
    color: var(--color-banner-muted);
  }

  /* Live Impact Strip */
  .impact-strip {
    background: var(--color-paper-2);
    border-bottom: var(--rule-hair) solid var(--color-rule);
    padding: var(--space-lg) 0;
  }

  .impact-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-lg);
    align-items: center;
  }

  .impact-item,
  .impact-cta {
    display: flex;
    flex-direction: column;
    gap: var(--space-2xs);
  }

  .impact-value {
    font-family: var(--font-display);
    font-size: var(--text-lg);
    font-weight: 700;
    color: var(--color-ink);
    line-height: 1.2;
  }

  .impact-label {
    font-size: var(--text-xs);
    color: var(--color-muted);
  }

  .impact-link {
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--color-accent);
    text-decoration: none;
  }

  .impact-link:hover {
    text-decoration: underline;
  }

  .section-top {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-md);
    flex-wrap: wrap;
  }

  .section-sub {
    font-size: var(--text-sm);
    margin-top: var(--space-xs);
  }

  .trust-section {
    background: var(--color-paper-2);
  }

  .trust-heading {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    margin-bottom: var(--space-lg);
  }

  .trust-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-md);
  }

  .trust-card {
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
    padding: var(--space-lg);
    border: var(--rule-hair) solid var(--color-rule);
    border-radius: var(--radius-md);
    background: var(--color-surface);
  }

  .trust-card h3 {
    font-size: var(--text-title);
  }

  .trust-card p {
    font-size: var(--text-sm);
    line-height: 1.55;
  }

  .trust-link {
    display: inline-block;
    margin-top: var(--space-md);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .nearby-status {
    margin-bottom: var(--space-md);
    padding: var(--space-sm) var(--space-md);
    border: var(--rule-hair) solid var(--color-accent-line);
    border-radius: var(--radius-sm);
    background: var(--color-accent-soft);
    color: var(--color-ink);
    font-size: var(--text-sm);
  }

  .empty-masjids {
    display: flex;
    align-items: center;
    gap: var(--space-md);
  }

  .section-actions {
    display: flex;
    gap: var(--space-xs);
    flex-wrap: wrap;
  }

  .search-inline {
    display: flex;
    gap: var(--space-xs);
    flex-wrap: wrap;
    align-items: center;
  }

  .search-input {
    width: 240px;
  }

  .chip-row {
    display: flex;
    gap: var(--space-xs);
    flex-wrap: wrap;
    margin: var(--space-lg) 0;
  }

  .notice-spaced {
    margin-bottom: var(--space-md);
  }

  .feed-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-lg);
  }

  .feed-card {
    display: flex;
    flex-direction: column;
    border: var(--rule-hair) solid var(--color-rule);
    border-radius: var(--radius-lg);
    min-width: 0;
    background: var(--color-surface);
    overflow: hidden;
    box-shadow: var(--shadow-sm);
    transition: border-color var(--dur-micro) var(--ease-out), box-shadow var(--dur-micro) var(--ease-out);
  }

  .feed-card:hover {
    box-shadow: var(--shadow-md);
    border-color: var(--color-rule-2);
  }

  .card-image-link {
    display: block;
    color: var(--color-ink);
    text-decoration: none;
    overflow: hidden;
  }

  .card-image,
  .image-fallback {
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    object-fit: cover;
    border-bottom: var(--rule-hair) solid var(--color-rule);
  }

  .image-fallback {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
    gap: var(--space-xs);
    background: var(--color-accent-soft);
    color: var(--color-accent);
    font-size: var(--text-xs);
    font-weight: 500;
  }

  .image-fallback-lg {
    background: var(--color-external-soft);
    color: var(--color-external);
  }

  .fallback-mark {
    font-family: var(--font-display);
    font-size: var(--text-xl);
    font-weight: 700;
  }

  .card-content {
    padding: var(--space-lg);
    display: flex;
    flex-direction: column;
    flex: 1;
    gap: var(--space-sm);
  }

  .card-badges {
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    flex-wrap: wrap;
  }

  .card-org {
    font-size: var(--text-xs);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-xs);
    flex-wrap: wrap;
  }

  .org-link {
    font-weight: 600;
    color: var(--color-ink);
    text-decoration: none;
  }

  .org-link:hover {
    color: var(--color-accent);
    text-decoration: underline;
  }

  .org-name {
    font-weight: 600;
    color: var(--color-ink);
  }

  .feed-card h3 {
    font-size: var(--text-title);
    line-height: 1.25;
  }

  .feed-card h3 a {
    color: var(--color-ink);
    text-decoration: none;
  }

  .feed-card h3 a:hover {
    color: var(--color-accent);
  }

  .card-description {
    font-size: var(--text-sm);
    line-height: 1.5;
  }

  .card-bottom {
    margin-top: auto;
    padding-top: var(--space-sm);
    border-top: var(--rule-hair) solid var(--color-rule);
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
  }

  .card-metric-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-xs);
    flex-wrap: wrap;
  }

  .card-amount {
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--color-ink);
  }

  .card-goal {
    font-weight: 400;
  }
  .event-funding { display: flex; flex-direction: column; gap: var(--space-xs); margin-top: auto; padding-top: var(--space-sm); }
  .pending-funding { font-size: var(--text-2xs); }

  .card-flow-hint {
    font-size: var(--text-xs);
  }

  .card-cta {
    width: 100%;
  }

  .source-footnote {
    margin-top: var(--space-md);
    font-size: var(--text-xs);
  }

  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-sm);
    padding: var(--space-lg);
  }

  .feed-skeleton {
    min-height: 320px;
    border: var(--rule-hair) solid var(--color-rule);
    border-radius: var(--radius-lg);
    background: var(--color-paper-2);
  }

  .shortages-section {
    border-bottom: none;
  }

  .table-card {
    border: var(--rule-hair) solid var(--color-rule);
    border-radius: var(--radius-md);
    overflow-x: auto;
    background: var(--color-surface);
    box-shadow: var(--shadow-xs);
  }

  .col-right {
    text-align: right;
  }

  .masjid-name-link {
    font-weight: 600;
    font-size: var(--text-sm);
    color: var(--color-ink);
    text-decoration: none;
  }

  .masjid-name-link:hover {
    color: var(--color-accent);
    text-decoration: underline;
  }

  .masjid-city-meta {
    font-size: var(--text-xs);
    margin-top: var(--space-3xs);
    display: flex;
    gap: var(--space-2xs);
  }

  .tonight-amount {
    font-weight: 600;
  }

  .tonight-pct {
    font-size: var(--text-xs);
  }

  @media (max-width: 980px) {
    .impact-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .feed-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .trust-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 680px) {
    .hero-banner {
      min-height: 380px;
    }
    .impact-grid {
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-md);
    }
    .feed-grid {
      grid-template-columns: minmax(0, 1fr);
    }
    .trust-grid {
      grid-template-columns: minmax(0, 1fr);
    }
    .search-input {
      width: 100%;
    }
  }
</style>
