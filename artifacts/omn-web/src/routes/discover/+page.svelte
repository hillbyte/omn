<script lang="ts">
  import { onMount } from 'svelte'
  import { page } from '$app/stores'
  import { apiFetch, formatMoney } from '$lib/api'
  import Mascot from '$lib/components/Mascot.svelte'
  import LaunchGoodLogo from '$lib/components/LaunchGoodLogo.svelte'
  import OsmMap, { type MapPin } from '$lib/components/OsmMap.svelte'
  import CountryLocation from '$lib/components/CountryLocation.svelte'

  interface MasjidRow {
    id: string
    name: string
    slug: string
    city: string
    address: string
    lat: number
    lng: number
    distanceKm: number | null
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
    masjidCountry: string | null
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

  let masjids = $state<MasjidRow[]>([])
  let launchGoodCampaigns = $state<LaunchGoodCampaignRow[]>([])
  let communityEvents = $state<CommunityEventRow[]>([])
  let loading = $state(true)
  let errorMsg = $state('')
  let q = $state('')
  let verifiedOnly = $state(false)
  let shortageOnly = $state(false)
  let activeView = $state<'all' | 'masjids' | 'launchgood'>('all')
  let nearbyCoords = $state<{ lat: number; lng: number } | null>(null)
  let locationBusy = $state(false)
  let locationMessage = $state('')

  async function load() {
    loading = true
    errorMsg = ''
    try {
      const sp = new URLSearchParams({ limit: '50' })
      if (q.trim()) sp.set('q', q.trim())
      if (verifiedOnly) sp.set('verifiedOnly', 'true')
      if (shortageOnly) sp.set('shortageOnly', 'true')
      if (nearbyCoords) {
        sp.set('lat', String(nearbyCoords.lat))
        sp.set('lng', String(nearbyCoords.lng))
      }

      const lgSp = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''

      const [masjidRes, lgRes, eventRes] = await Promise.all([
        apiFetch<MasjidRow[]>(`/v1/masjids?${sp.toString()}`),
        apiFetch<LaunchGoodCampaignRow[]>(`/v1/launchgood/campaigns${lgSp}`),
        apiFetch<CommunityEventRow[]>('/v1/events'),
      ])
      masjids = masjidRes.data
      launchGoodCampaigns = lgRes.data
      communityEvents = eventRes.data
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Failed to load discovery results.'
    } finally {
      loading = false
    }
  }

  function findNearby() {
    if (!navigator.geolocation) {
      nearbyCoords = null
      locationMessage = 'Location is unavailable in this browser. Search by masjid or city instead.'
      load()
      return
    }

    locationBusy = true
    locationMessage = ''
    navigator.geolocation.getCurrentPosition(
      (position) => {
        nearbyCoords = { lat: position.coords.latitude, lng: position.coords.longitude }
        locationBusy = false
        locationMessage = 'Nearby masjids are sorted by distance for this search. Your location is not saved to your profile.'
        load()
      },
      (positionError) => {
        nearbyCoords = null
        locationBusy = false
        locationMessage =
          positionError.code === positionError.PERMISSION_DENIED
            ? 'Location permission was declined. Search for a masjid or city instead.'
            : 'We could not get your location. Search for a masjid or city instead.'
        load()
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    )
  }

  function clearNearbySort() {
    nearbyCoords = null
    locationMessage = 'Nearby sorting is off. Search by masjid or city, or choose Near me.'
    load()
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
      subtitle: [
        m.distanceKm !== null ? `${m.distanceKm} km away` : '',
        m.tonightShortageMinor > 0
          ? `${m.city}, ${formatMoney(m.tonightShortageMinor, m.currency)} needed tonight`
          : `${m.city}, ${m.verified ? 'Verified' : 'Pending verification'}`,
      ]
        .filter(Boolean)
        .join(' · '),
    })),
  )
  const filteredEvents = $derived(
    q.trim()
      ? communityEvents.filter((event) =>
          `${event.title} ${event.masjidName} ${event.masjidCity}`.toLowerCase().includes(q.trim().toLowerCase()),
        )
      : communityEvents,
  )
</script>

<section class="section discover-section">
  <div class="container">
    <div class="discover-top">
      <div>
        <div class="discover-title">
          <h1>Discover masjids &amp; campaigns</h1>
        </div>
        <p class="muted discover-sub">
          Find nearby verified masjids, search by city, explore the map, or browse staff-curated
          <span class="discover-logo-inline"><LaunchGoodLogo width={88} compact officialLink /></span>
          campaigns.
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
          <LaunchGoodLogo
            width={82}
            compact
            tone={activeView === 'launchgood' ? 'light' : 'default'}
          /> ({launchGoodCampaigns.length})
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
        class="input filter-input"
        type="search"
        bind:value={q}
        placeholder="Filter by masjid, city, or campaign…"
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
      <button type="button" class="btn btn-primary btn-sm btn-pill" onclick={findNearby} disabled={locationBusy}>
        {locationBusy ? 'Finding nearby…' : 'Near me'}
      </button>
      {#if nearbyCoords}
        <button type="button" class="btn btn-sm btn-pill" onclick={clearNearbySort}>Clear nearby sort</button>
      {/if}
      <button type="submit" class="btn btn-primary btn-sm btn-pill">Apply</button>
    </form>

    {#if locationMessage}
      <p class="location-message" role="status">{locationMessage}</p>
    {/if}

    {#if errorMsg}
      <div class="notice notice-top" role="alert">
        <strong>Notice</strong>
        <span>{errorMsg}</span>
      </div>
    {/if}

    {#if activeView !== 'launchgood'}
      <div class="map-wrap">
        <OsmMap {pins} height="380px" />
      </div>

      {#if loading}
        <p class="muted">Loading masjids…</p>
      {:else if masjids.length === 0}
        <div class="panel discovery-empty">
          <Mascot variant="badge" size={38} />
          <p class="muted">No masjids matched your filter. Try another city or search term.</p>
        </div>
      {:else}
        <div class="table-card">
          <table class="omn-table">
            <thead>
              <tr>
                <th>Masjid</th>
                <th>Address</th>
                {#if nearbyCoords}<th class="col-right">Distance</th>{/if}
                <th>Verification</th>
                <th class="col-right">Tonight’s shortage</th>
                <th class="col-right">Profile</th>
              </tr>
            </thead>
            <tbody>
              {#each masjids as m (m.id)}
                <tr>
                  <td>
                    <a href="/masjid/{m.slug}" class="row-link">{m.name}</a>
                    <div class="muted row-city">{m.city}</div>
                  </td>
                  <td class="muted">{m.address}</td>
                  {#if nearbyCoords}
                    <td class="num col-right">{m.distanceKm === null ? '—' : `${m.distanceKm} km`}</td>
                  {/if}
                  <td>
                    {#if m.verified}
                      <span class="badge badge-verified">Verified</span>
                    {:else}
                      <span class="badge">Pending</span>
                    {/if}
                  </td>
                  <td class="num col-right row-amount">
                    {m.tonightShortageMinor > 0
                      ? formatMoney(m.tonightShortageMinor, m.currency)
                      : m.tonight
                        ? 'Covered'
                        : 'None'}
                  </td>
                  <td class="col-right">
                    <a href="/masjid/{m.slug}" class="btn btn-sm btn-pill">Open</a>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}

      <section class="omn-events" aria-labelledby="omn-events-title">
        <div class="lg-head">
          <h2 id="omn-events-title">Masjid needs &amp; events</h2>
          <p class="muted lg-sub">Direct contributions go to the masjid using its approved payment details.</p>
        </div>
        {#if loading}
          <p class="muted">Loading masjid needs…</p>
        {:else if filteredEvents.length === 0}
          <div class="panel discovery-empty">
            <Mascot variant="badge" size={38} />
            <p class="muted">No active masjid needs or events match this search.</p>
          </div>
        {:else}
          <div class="omn-event-grid">
            {#each filteredEvents as event (event.id)}
              <article class="omn-event-card" data-testid="discover-omn-event-{event.id}">
                <div class="omn-event-meta">
                  <span class="badge badge-omn">{event.type.replaceAll('_', ' ')}</span>
                  {#if event.verified}<span class="badge badge-verified">Verified masjid</span>{/if}
                </div>
                <h3><a href="/events/{event.id}">{event.title}</a></h3>
                <a class="org-link" href="/masjid/{event.masjidSlug}">{event.masjidName}</a>
                <p class="muted event-location"><CountryLocation city={event.masjidCity} country={event.masjidCountry} /></p>
                {#if event.description}<p class="muted omn-event-description">{event.description}</p>{/if}
                {#if event.funding && event.funding.goalMinor > 0}
                  <div
                    class="progress-track"
                    role="progressbar"
                    aria-label="{event.funding.fundedPercentage}% of target confirmed"
                    aria-valuenow={event.funding.fundedPercentage}
                    aria-valuemin="0"
                    aria-valuemax="100"
                  >
                    <div class="progress-fill" style="width: {Math.min(100, Math.max(0, event.funding.fundedPercentage))}%;"></div>
                  </div>
                  <div class="event-metrics">
                    <strong class="num">{formatMoney(event.funding.confirmedMinor, event.funding.currency)} raised</strong>
                    <span class="muted num">of {formatMoney(event.funding.goalMinor, event.funding.currency)}</span>
                  </div>
                  {#if event.funding.pendingMinor > 0}
                    <p class="muted pending-note">{formatMoney(event.funding.pendingMinor, event.funding.currency)} awaiting masjid confirmation</p>
                  {/if}
                {:else}
                  <p class="muted">Community event</p>
                {/if}
                <a class="btn btn-primary btn-sm btn-pill" href="/events/{event.id}">View need &amp; give</a>
              </article>
            {/each}
          </div>
        {/if}
      </section>
    {/if}

    {#if activeView !== 'masjids'}
      <div class="lg-section">
        <div class="lg-head">
          <div>
            <h2 class="lg-title">Featured <LaunchGoodLogo width={142} officialLink /> campaigns</h2>
            <p class="muted lg-sub">
              Selected by OMN staff. Donations are completed directly on LaunchGood.com.
            </p>
          </div>
        </div>

        {#if loading}
          <p class="muted">Loading LaunchGood campaigns…</p>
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
            {#each launchGoodCampaigns as camp, idx (camp.id)}
              <article class="lg-card" data-testid="discover-lg-{camp.externalId}">
                <a href={camp.url} target="_blank" rel="noopener noreferrer" class="lg-img-link">
                  {#if camp.imageUrl}
                    <img
                      class="lg-img"
                      src={camp.imageUrl}
                      alt=""
                      fetchpriority={idx === 0 ? 'high' : undefined}
                      loading={idx === 0 ? 'eager' : 'lazy'}
                    />
                  {:else}
                    <div class="lg-img-fallback">
                      <span class="lg-mark">LG</span>
                      <LaunchGoodLogo width={112} />
                    </div>
                  {/if}
                </a>
                <div class="lg-body">
                  <div class="lg-badges">
                    <span class="badge badge-launchgood"><LaunchGoodLogo width={76} compact officialLink /></span>
                    {#if camp.zakatVerified}
                      <span class="badge badge-zakat">Zakat verified</span>
                    {/if}
                  </div>
                  <div class="lg-org">
                    <strong>{camp.organization?.name || camp.creatorName || 'LaunchGood Organizer'}</strong>
                    {#if camp.location}
                      <span class="muted">{camp.location}</span>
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
                      class="btn btn-sm btn-pill lg-cta"
                    >
                      <span>Donate on</span>
                      <LaunchGoodLogo width={78} compact />
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                        <path d="M7 17 17 7M7 7h10v10" />
                      </svg>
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
  .discover-section {
    border-bottom: none;
  }

  .discover-top {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-md);
    flex-wrap: wrap;
  }

  .discover-sub {
    margin-top: var(--space-xs);
    font-size: var(--text-sm);
  }

  .discover-title {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
  }

  .location-message {
    margin-top: var(--space-sm);
    padding: var(--space-sm) var(--space-md);
    border: var(--rule-hair) solid var(--color-accent-line);
    border-radius: var(--radius-sm);
    background: var(--color-accent-soft);
    color: var(--color-ink);
    font-size: var(--text-sm);
  }

  .discovery-empty {
    display: flex;
    align-items: center;
    gap: var(--space-md);
  }

  .view-tabs {
    display: flex;
    gap: var(--space-xs);
    flex-wrap: wrap;
  }

  .filter-bar {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    flex-wrap: wrap;
    margin-top: var(--space-lg);
    padding: var(--space-md);
  }

  .filter-input {
    max-width: 340px;
  }

  .check-label {
    display: inline-flex;
    align-items: center;
    gap: var(--space-xs);
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .notice-top {
    margin-top: var(--space-md);
  }

  .map-wrap {
    margin: var(--space-lg) 0;
    border-radius: var(--radius-md);
    overflow: hidden;
    border: var(--rule-hair) solid var(--color-rule);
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

  .row-link {
    font-weight: 600;
    color: var(--color-ink);
    text-decoration: none;
  }

  .row-link:hover {
    color: var(--color-accent);
    text-decoration: underline;
  }

  .row-city {
    font-size: var(--text-xs);
  }

  .row-amount {
    font-weight: 600;
  }

  .lg-section {
    margin-top: var(--space-xl);
  }

  .lg-head {
    margin-bottom: var(--space-md);
  }

  .lg-title {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    color: var(--color-forest);
  }

  .discover-logo-inline {
    display: inline-flex;
    align-items: center;
    margin-inline: 3px;
    vertical-align: middle;
  }

  .lg-sub {
    font-size: var(--text-sm);
    margin-top: var(--space-2xs);
  }

  .lg-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-lg);
  }
  .omn-events { margin-top: var(--space-xl); }
  .omn-event-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-md); }
  .omn-event-card {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-sm);
    min-width: 0;
    padding: var(--space-lg);
    border: var(--rule-hair) solid var(--color-rule);
    border-radius: 22px;
    background: var(--color-surface);
    box-shadow: var(--shadow-sm);
    transition: transform var(--dur-short) var(--ease-out), box-shadow var(--dur-short) var(--ease-out), border-color var(--dur-short) var(--ease-out);
  }
  .omn-event-card:hover {
    transform: translateY(-4px);
    box-shadow: var(--shadow-md);
    border-color: var(--color-lime-line);
  }
  .omn-event-card h3 { font-size: var(--text-title); }
  .omn-event-card h3 a { color: var(--color-ink); text-decoration: none; }
  .omn-event-meta { display: flex; flex-wrap: wrap; gap: var(--space-xs); }
  .omn-event-description { display: -webkit-box; overflow: hidden; line-clamp: 3; -webkit-line-clamp: 3; -webkit-box-orient: vertical; }
  .event-metrics { display: flex; justify-content: space-between; gap: var(--space-xs); width: 100%; font-size: var(--text-xs); }
  .pending-note { font-size: var(--text-2xs); }
  .omn-event-card > .btn { margin-top: auto; }

  .lg-card {
    display: flex;
    flex-direction: column;
    border: var(--rule-hair) solid var(--color-rule);
    border-radius: 22px;
    overflow: hidden;
    background: var(--color-surface);
    box-shadow: var(--shadow-sm);
    transition: transform var(--dur-short) var(--ease-out), box-shadow var(--dur-short) var(--ease-out), border-color var(--dur-short) var(--ease-out);
  }

  .lg-card:hover {
    transform: translateY(-4px);
    box-shadow: var(--shadow-md);
    border-color: var(--color-lime-line);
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
    border-bottom: var(--rule-hair) solid var(--color-rule);
  }

  .lg-img-fallback {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-2xs);
    background: var(--color-external-soft);
    color: var(--color-external);
    font-size: var(--text-xs);
  }

  .lg-mark {
    font-family: var(--font-display);
    font-size: var(--text-xl);
    font-weight: 700;
  }

  .lg-body {
    padding: var(--space-lg);
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
    flex: 1;
  }

  .lg-badges {
    display: flex;
    gap: var(--space-xs);
    flex-wrap: wrap;
  }

  .lg-org {
    font-size: var(--text-xs);
    display: flex;
    justify-content: space-between;
    gap: var(--space-xs);
    flex-wrap: wrap;
  }

  .lg-card h3 {
    font-size: var(--text-title);
    line-height: 1.25;
  }

  .lg-card h3 a {
    color: var(--color-ink);
    text-decoration: none;
  }

  .lg-card h3 a:hover {
    color: var(--color-accent);
  }

  .lg-footer {
    margin-top: auto;
    padding-top: var(--space-sm);
    border-top: var(--rule-hair) solid var(--color-rule);
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
  }

  .lg-metrics {
    display: flex;
    justify-content: space-between;
    gap: var(--space-xs);
    font-size: var(--text-xs);
    flex-wrap: wrap;
  }

  .lg-cta {
    width: 100%;
  }

  @media (max-width: 960px) {
    .lg-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .omn-event-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }

  @media (max-width: 640px) {
    .lg-grid {
      grid-template-columns: minmax(0, 1fr);
    }
    .omn-event-grid { grid-template-columns: minmax(0, 1fr); }
    .discover-title { align-items: flex-start; }
  }
</style>
