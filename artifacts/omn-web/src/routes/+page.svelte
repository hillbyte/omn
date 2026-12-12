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

  let masjids = $state<MasjidRow[]>([])
  let feed = $state<CommunityEventRow[]>([])
  let feedFilter = $state<string>('all')
  let loading = $state(true)
  let feedLoading = $state(true)
  let feedError = $state('')
  let error = $state('')
  let query = $state('')
  let selectedCity = $state('')

  const cityPresets = [
    { name: 'All', city: '', lat: null, lng: null },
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

  async function loadFeed(type = 'all') {
    feedFilter = type
    const sp = type === 'all' ? '' : `?type=${encodeURIComponent(type)}`
    feedLoading = true
    feedError = ''
    try {
      const res = await apiFetch<CommunityEventRow[]>(`/v1/events${sp}`)
      feed = res.data
    } catch (err) {
      feedError = err instanceof Error ? err.message : 'Could not load community posts.'
    } finally {
      feedLoading = false
    }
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
    loadFeed('all')
  })

  const totalTonightShortage = $derived(
    masjids.reduce((acc, m) => acc + (m.tonightShortageMinor || 0), 0),
  )
</script>

<!-- Mascot-Branded Hero (inspired by clean peeking mascot layout, strictly 3 colors) -->
<section class="hero-band">
  <div class="container hero-grid">
    <div class="hero-left">
      <h1>
        Verified masjids,<br />
        <span class="accent-pine">honest</span> community giving.
      </h1>

      <div class="hero-actions">
        <a href="#shortages" class="btn btn-primary">Cover tonight's gap</a>
        <a href="/discover" class="btn">Explore map</a>
      </div>

      <div class="hero-sublink">
        <a href="/dashboard">Masjid manager? Post a need or event</a>
      </div>
    </div>

    <div class="hero-right">
      <p class="hero-blurb">
        <strong>One trusted place for your masjid.</strong> Prayer times, Ramadan iftar calendars,
        urgent repairs, and local events — settled directly to verified trusts.
      </p>

      <div class="hero-mascot-wrap">
        <Mascot variant="hero" size={200} />
      </div>
    </div>
  </div>
</section>

<!-- Quiet Sincerity (Ikhlas) Reminder -->
<section class="sincerity-band" aria-label="Sincerity reminder">
  <div class="container sincerity-inner">
    <Mascot variant="badge" size={30} />
    <p class="sincerity-text">
      <strong>Renew your intention.</strong> Give quietly, sincerely, for the sake of Allah alone.
      We never hold funds.
    </p>
    <span class="num sincerity-metric">
      Tonight's open gap: <strong>{formatMoney(totalTonightShortage, 'INR')}</strong>
    </span>
  </div>
</section>

<!-- Masjids Ranked by Tonight's Shortage -->
<section id="shortages" class="section">
  <div class="container">
    <div class="section-top">
      <div>
        <h2>Masjids near you</h2>
        <p class="muted" style="font-size: 14px; margin-top: 4px;">
          Ranked by tonight's remaining need.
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
        <button type="submit" class="btn btn-primary btn-sm">Search</button>
        <button type="button" class="btn btn-sm" onclick={useMyLocation}>Near me</button>
      </form>
    </div>

    <div class="chip-row">
      {#each cityPresets as preset}
        <button
          type="button"
          class="btn btn-sm"
          class:btn-primary={selectedCity === preset.city}
          onclick={() => pickCity(preset)}
        >
          {preset.name}
        </button>
      {/each}
    </div>

    {#if error}
      <div class="notice" style="margin-bottom: 16px;">
        <strong>[!]</strong>
        <span>{error}</span>
      </div>
    {/if}

    {#if loading}
      <p class="muted">Loading...</p>
    {:else if masjids.length === 0}
      <div class="panel"><p class="muted">No masjids found.</p></div>
    {:else}
      <div class="table-wrap">
        <table class="omn-table">
          <thead>
            <tr>
              <th>Masjid</th>
              <th>Status</th>
              <th>30-night strip</th>
              <th style="text-align: right;">Tonight</th>
              <th style="text-align: right;"></th>
            </tr>
          </thead>
          <tbody>
            {#each masjids as m (m.id)}
              <tr>
                <td>
                  <a href="/masjid/{m.slug}" style="font-weight: 500; font-size: 15px;">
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
                    <div class="muted num" style="font-size: 13px;">
                      {m.tonight.confirmedPct}% confirmed
                    </div>
                  {:else}
                    <span class="muted">—</span>
                  {/if}
                </td>
                <td style="text-align: right;">
                  <a
                    href="/masjid/{m.slug}"
                    class="btn btn-sm"
                    class:btn-primary={m.tonightShortageMinor > 0}
                  >
                    {m.tonightShortageMinor > 0 ? 'Cover' : 'Open'}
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

<!-- Multipurpose Platform: Masjid Needs, Fundraisers, Events & Volunteers -->
<section class="section" style="border-bottom: none;">
  <div class="container">
    <div class="section-top">
      <div>
        <h2>Community needs &amp; events</h2>
        <p class="muted" style="font-size: 14px; margin-top: 4px;">
          Repairs, utility bills, community classes, volunteer drives, and Ramadan funds.
        </p>
      </div>
      <a href="/dashboard" class="btn btn-sm">Post a need</a>
    </div>

    <div class="chip-row">
      {#each [
        { id: 'all', label: 'All' },
        { id: 'urgent_need', label: 'Masjid needs' },
        { id: 'iftar_fund', label: 'Iftar funds' },
        { id: 'community', label: 'Events' },
        { id: 'volunteer_drive', label: 'Volunteers' },
      ] as tab}
        <button
          type="button"
          class="btn btn-sm"
          class:btn-primary={feedFilter === tab.id}
          onclick={() => loadFeed(tab.id)}
        >
          {tab.label}
        </button>
      {/each}
    </div>

    {#if feedError}
      <div class="notice" role="alert"><strong>!</strong><span>{feedError}</span><button class="btn btn-sm" type="button" onclick={() => loadFeed(feedFilter)}>Retry</button></div>
    {:else if feedLoading}
      <div class="feed-grid" aria-label="Loading community posts">{#each [1, 2, 3] as item}<div class="feed-skeleton" aria-hidden="true"></div>{/each}</div>
    {:else if feed.length === 0}
      <div class="panel"><p class="muted">No active posts in this category yet.</p></div>
    {:else}
      <div class="feed-grid">
        {#each feed as item (item.id)}
          <article class="feed-card" data-testid="community-post-{item.id}">
            <a href="/events/{item.id}" class="card-image-link" aria-label="View {item.title}">
              {#if item.imageUrl}
                <img class="card-image" src={item.imageUrl} alt="" loading="lazy" />
              {:else}
                <div class="image-fallback" aria-label="No image provided">
                  <span class="fallback-mark">OMN</span><span>Community post</span>
                </div>
              {/if}
            </a>
            <div class="card-content">
              <div class="card-kicker"><span class="badge" class:badge-verified={item.type === 'urgent_need'}>{eventTypeLabel[item.type] ?? item.type}</span><span class="num card-target">{item.goalMinor > 0 ? formatMoney(item.goalMinor, item.currency) : 'Open target'}</span></div>
              <h3><a href="/events/{item.id}">{item.title}</a></h3>
              {#if item.description}<p class="muted card-description">{item.description.slice(0, 120)}{item.description.length > 120 ? '…' : ''}</p>{/if}
              <div class="card-footer"><a href="/masjid/{item.masjidSlug}">{item.masjidName}</a><span class="muted">{item.masjidCity}</span><a class="card-open" href="/events/{item.id}">Open post</a></div>
            </div>
          </article>
        {/each}
      </div>
    {/if}
  </div>
</section>

<style>
  .hero-band {
    border-bottom: 1px solid var(--line-strong);
    padding-top: 52px;
    padding-bottom: 0;
    overflow: hidden;
  }

  .hero-grid {
    display: grid;
    grid-template-columns: 1.2fr 0.8fr;
    gap: 40px;
    align-items: end;
  }

  .hero-left {
    padding-bottom: 52px;
  }

  .hero-left h1 {
    font-size: 48px;
    line-height: 1.08;
    font-weight: 600;
  }

  .hero-actions {
    display: flex;
    gap: 10px;
    margin-top: 28px;
    flex-wrap: wrap;
  }

  .hero-sublink {
    margin-top: 14px;
    font-size: 14px;
  }

  .hero-right {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 28px;
  }

  .hero-blurb {
    font-size: 16px;
    line-height: 1.5;
    color: var(--ink-muted);
    max-width: 38ch;
  }

  .hero-blurb strong {
    color: var(--ink);
    font-weight: 600;
  }

  .hero-mascot-wrap {
    display: flex;
    justify-content: center;
    align-items: flex-end;
    line-height: 0;
    margin-bottom: -1px;
  }

  .sincerity-band {
    border-bottom: 1px solid var(--line);
    background: var(--pine-soft);
    padding: 12px 0;
  }

  .sincerity-inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    flex-wrap: wrap;
    font-size: 14px;
  }

  .sincerity-text {
    flex: 1;
    min-width: 220px;
  }

  .sincerity-metric {
    font-size: 14px;
    color: var(--pine);
  }

  .section-top {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
  }

  .search-inline {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .chip-row {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    margin: 16px 0 20px;
  }

  .table-wrap {
    overflow-x: auto;
  }
  .feed-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
  .feed-card { border: 1px solid var(--line-strong); min-width: 0; background: var(--paper); }
  .card-image-link { display: block; color: var(--ink); text-decoration: none; }
  .card-image, .image-fallback { display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-bottom: 1px solid var(--line); }
  .image-fallback { display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 7px; background: var(--pine-soft); color: var(--pine); font-size: 13px; letter-spacing: .04em; }
  .fallback-mark { font-family: var(--font-serif); font-size: 28px; letter-spacing: .14em; }
  .card-content { padding: 16px; }
  .card-kicker, .card-footer { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .card-kicker { justify-content: space-between; }
  .card-target { font-size: 13px; font-weight: 600; color: var(--pine); }
  .feed-card h3 { margin-top: 12px; font-size: 21px; }
  .feed-card h3 a { color: var(--ink); text-decoration: none; }
  .card-description { margin-top: 8px; font-size: 14px; }
  .card-footer { margin-top: 16px; border-top: 1px solid var(--line); padding-top: 12px; font-size: 13px; }
  .card-open { margin-left: auto; font-weight: 600; }
  .feed-skeleton { min-height: 260px; border: 1px solid var(--line); background: var(--ink-wash); }

  @media (max-width: 860px) {
    .feed-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .hero-grid {
      grid-template-columns: 1fr;
      gap: 24px;
    }
    .hero-left {
      padding-bottom: 8px;
    }
    .hero-left h1 {
      font-size: 36px;
    }
  }
  @media (max-width: 560px) { .feed-grid { grid-template-columns: 1fr; } }
</style>
