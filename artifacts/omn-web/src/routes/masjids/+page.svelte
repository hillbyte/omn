<script lang="ts">
  import { onMount } from 'svelte'
  import { page } from '$app/stores'
  import { apiFetch } from '$lib/api'
  import Mascot from '$lib/components/Mascot.svelte'
  import CountryLocation from '$lib/components/CountryLocation.svelte'

  interface MasjidRow {
    id: string
    name: string
    slug: string
    country: string
    city: string
    address: string
    lat: number
    lng: number
    status: string
    verified: boolean
    distanceKm: number | null
    tonightShortageMinor: number
    currency: string
    tonight?: { confirmedPct: number; fundedPct: number } | null
  }

  const PAGE_SIZE = 100
  const RADIUS_OPTIONS = [5, 10, 25, 50, 100, 250]

  let masjids = $state<MasjidRow[]>([])
  let loading = $state(true)
  let errorMsg = $state('')
  let q = $state('')
  let country = $state('')
  let verifiedOnly = $state(false)
  let radiusKm = $state('')
  let nearbyCoords = $state<{ lat: number; lng: number } | null>(null)
  let locationBusy = $state(false)
  let locationMessage = $state('')
  let followAccess = $state<'loading' | 'signed-in' | 'signed-out' | 'error'>('loading')
  let followedMasjidIds = $state<string[]>([])
  let followActionId = $state('')
  let followActionMessage = $state('')

  async function loadFollowAccess() {
    try {
      const session = await apiFetch<{ user: unknown | null }>('/v1/auth/me?audience=web')
      if (!session.data.user) {
        followAccess = 'signed-out'
        return
      }

      const response = await apiFetch<{ follows: Array<{ masjidId: string }> }>('/v1/me/follows')
      followedMasjidIds = response.data.follows.map((follow) => follow.masjidId)
      followAccess = 'signed-in'
    } catch {
      followAccess = 'error'
      followActionMessage = 'Follow controls are unavailable. You can still manage follows from your account.'
    }
  }

  async function followMasjid(masjid: MasjidRow) {
    if (followActionId) return
    followActionId = masjid.id
    followActionMessage = ''
    try {
      await apiFetch('/v1/me/follows', {
        method: 'POST',
        body: JSON.stringify({ masjidId: masjid.id }),
      })
      if (!followedMasjidIds.includes(masjid.id)) {
        followedMasjidIds = [...followedMasjidIds, masjid.id]
      }
      followActionMessage = `${masjid.name} is now in your followed masjids. Email alerts remain off until you choose them.`
    } catch (error) {
      followActionMessage = error instanceof Error ? error.message : 'This masjid could not be followed.'
    } finally {
      followActionId = ''
    }
  }

  async function loadMasjids() {
    loading = true
    errorMsg = ''
    try {
      const makePath = (offset: number) => {
        const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) })
        if (nearbyCoords) {
          params.set('lat', String(nearbyCoords.lat))
          params.set('lng', String(nearbyCoords.lng))
        }
        return `/v1/masjids?${params.toString()}`
      }

      const firstPage = await apiFetch<MasjidRow[]>(makePath(0))
      const rows = [...firstPage.data]
      const total = firstPage.meta?.total ?? rows.length
      const offsets: number[] = []
      for (let offset = PAGE_SIZE; offset < total; offset += PAGE_SIZE) offsets.push(offset)
      const rest = await Promise.all(
        offsets.map((offset) => apiFetch<MasjidRow[]>(makePath(offset))),
      )
      for (const result of rest) rows.push(...result.data)
      masjids = rows
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Masjids could not be loaded right now.'
    } finally {
      loading = false
    }
  }

  function findNearby() {
    if (!navigator.geolocation) {
      locationMessage = 'Location is not available in this browser. You can still search by name, city, or country.'
      return
    }

    locationBusy = true
    locationMessage = ''
    navigator.geolocation.getCurrentPosition(
      (position) => {
        nearbyCoords = { lat: position.coords.latitude, lng: position.coords.longitude }
        locationBusy = false
        locationMessage = 'Sorted by distance from your location. Your coordinates are only used for this search and are not saved.'
        void loadMasjids()
      },
      (positionError) => {
        locationBusy = false
        locationMessage =
          positionError.code === positionError.PERMISSION_DENIED
            ? 'Location permission was declined. Search by name, city, or country instead.'
            : 'We could not get your location. Check your browser settings or search by name, city, or country.'
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    )
  }

  function clearNearby() {
    nearbyCoords = null
    radiusKm = ''
    locationMessage = 'Nearby sorting is off. Choose Near me whenever you want to find masjids close by.'
    void loadMasjids()
  }

  const countryOptions = $derived(
    [...new Set(masjids.map((masjid) => masjid.country.trim()).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b),
    ),
  )

  const filteredMasjids = $derived.by(() => {
    const term = q.trim().toLocaleLowerCase()
    return masjids.filter((masjid) => {
      const matchesSearch =
        !term ||
        [masjid.name, masjid.city, masjid.address, masjid.country]
          .join(' ')
          .toLocaleLowerCase()
          .includes(term)
      const matchesCountry = !country || masjid.country === country
      const matchesVerified = !verifiedOnly || masjid.verified
      const matchesRadius =
        !radiusKm ||
        (nearbyCoords !== null &&
          masjid.distanceKm !== null &&
          masjid.distanceKm <= Number(radiusKm))
      return matchesSearch && matchesCountry && matchesVerified && matchesRadius
    })
  })

  onMount(() => {
    q = $page.url.searchParams.get('q') ?? ''
    void loadMasjids()
    void loadFollowAccess()
  })
</script>

<svelte:head>
  <title>Find a masjid | Open Masjid Network</title>
  <meta
    name="description"
    content="Find a nearby masjid in the Open Masjid Network's human-verified community directory."
  />
</svelte:head>

<section class="directory">
  <div class="container">
    <header class="directory-hero">
      <div class="hero-copy">
        <h1>Find a <em>masjid.</em></h1>
        <p class="hero-intro">
          Search by masjid, city, or country. Use Near me to see places close to you.
        </p>
      </div>
    </header>

    <section class="directory-body" aria-label="Masjid directory">
      <div class="directory-heading">
        <div>
          <h2>Masjid directory</h2>
        </div>
        {#if !loading && !errorMsg}
          <p class="result-count" aria-live="polite" data-testid="text-masjid-result-count">
            <strong>{filteredMasjids.length}</strong>
            {filteredMasjids.length === 1 ? 'masjid' : 'masjids'}
            {#if filteredMasjids.length !== masjids.length}
              <span>of {masjids.length}</span>
            {/if}
          </p>
        {/if}
      </div>

      <form class="filter-panel" role="search" aria-label="Filter masjid directory" data-testid="form-directory-filters" onsubmit={(event) => event.preventDefault()}>
        <label class="search-field">
          <span class="sr-only">Search by masjid, city, address, or country</span>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="7"></circle>
            <path d="m16.2 16.2 4.3 4.3"></path>
          </svg>
          <input
            type="search"
            bind:value={q}
            placeholder="Masjid, city, address, or country"
            autocomplete="off"
            data-testid="input-directory-search"
          />
          {#if q}
            <button class="clear-search" type="button" aria-label="Clear search" data-testid="button-clear-directory-search" onclick={() => (q = '')}>
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"></path></svg>
            </button>
          {/if}
        </label>

        <label class="country-field">
          <span class="sr-only">Filter by country</span>
          <select bind:value={country} aria-label="Filter by country" data-testid="select-directory-country">
            <option value="">All countries</option>
            {#each countryOptions as option (option)}
              <option value={option}>{option}</option>
            {/each}
          </select>
          <svg class="select-chevron" viewBox="0 0 16 16" aria-hidden="true">
            <path d="m4 6 4 4 4-4"></path>
          </svg>
        </label>

        <button
          type="button"
          class="nearby-button"
          class:nearby-active={nearbyCoords}
          onclick={findNearby}
          disabled={locationBusy}
          data-testid="button-directory-nearby"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="10" cy="10" r="6.4"></circle>
            <circle cx="10" cy="10" r="2"></circle>
            <path d="M10 1.5v2M18.5 10h-2M10 18.5v-2M1.5 10h2"></path>
          </svg>
          {locationBusy ? 'Finding you…' : nearbyCoords ? 'Near me · on' : 'Near me'}
        </button>

        <div class="filter-divider" aria-hidden="true"></div>

        <label class="verified-toggle">
          <input type="checkbox" bind:checked={verifiedOnly} data-testid="input-directory-verified" />
          <span class="toggle-ui" aria-hidden="true"></span>
          <span>Verified only</span>
        </label>

        {#if nearbyCoords}
          <label class="radius-field">
            <span>Within</span>
            <select bind:value={radiusKm} aria-label="Limit results by distance" data-testid="select-directory-radius">
              <option value="">Any distance</option>
              {#each RADIUS_OPTIONS as radius (radius)}
                <option value={String(radius)}>{radius} km</option>
              {/each}
            </select>
            <svg class="select-chevron" viewBox="0 0 16 16" aria-hidden="true">
              <path d="m4 6 4 4 4-4"></path>
            </svg>
          </label>
          <button class="clear-location" type="button" data-testid="button-directory-clear-location" onclick={clearNearby}>Clear location</button>
        {/if}
      </form>

      {#if locationMessage}
        <p class="location-message" role="status" data-testid="status-directory-location">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="10" cy="10" r="7.2"></circle>
            <path d="M10 9v4M10 6.3v.1"></path>
          </svg>
          {locationMessage}
        </p>
      {/if}
      {#if followActionMessage}
        <p class="follow-action-message" role="status" data-testid="directory-follow-status">{followActionMessage}</p>
      {/if}

      {#if errorMsg}
        <div class="state-card error-card" role="alert">
          <div class="state-icon error-icon">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5M12 17h.01"></path><path d="M10.3 3.9 2.6 17.2A1.9 1.9 0 0 0 4.2 20h15.6a1.9 1.9 0 0 0 1.6-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z"></path></svg>
          </div>
          <div>
            <h3>We couldn’t load the directory</h3>
            <p>{errorMsg}</p>
            <button class="retry-button" type="button" data-testid="button-directory-retry" onclick={loadMasjids}>Try again</button>
          </div>
        </div>
      {:else if loading}
        <div class="listing-grid" aria-label="Loading masjids" aria-busy="true">
          {#each [1, 2, 3, 4, 5, 6] as item (item)}
            <div class="skeleton-card">
              <div class="skeleton-head"><span></span><i></i></div>
              <div class="skeleton-line skeleton-title"></div>
              <div class="skeleton-line skeleton-location"></div>
              <div class="skeleton-line skeleton-address"></div>
              <div class="skeleton-foot"></div>
            </div>
          {/each}
        </div>
      {:else if filteredMasjids.length === 0}
        <div class="state-card empty-card">
          <div class="empty-mascot"><Mascot variant="badge" size={52} tone="lime" /></div>
          <div>
            <h3>{masjids.length ? 'No masjids match these filters' : 'The directory is taking a quiet moment'}</h3>
            <p>
              {masjids.length
                ? 'Try another search or clear a filter to see more of the community.'
                : 'There are no masjids to show right now. Please check back soon.'}
            </p>
            {#if masjids.length}
              <button
                class="retry-button"
                type="button"
                data-testid="button-directory-clear-filters"
                onclick={() => {
                  q = ''
                  country = ''
                  verifiedOnly = false
                  radiusKm = ''
                }}
              >
                Clear all filters
              </button>
            {/if}
          </div>
        </div>
      {:else}
        <div class="listing-grid">
          {#each filteredMasjids as masjid, index (masjid.id)}
            <article class="masjid-card" data-testid="card-directory-masjid-{masjid.id}" style={`--card-index: ${Math.min(index, 8)}`}>
              <div class="card-topline">
                {#if masjid.verified}
                  <span class="verified-badge">
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="m3.5 8.2 2.7 2.6 6.3-6"></path>
                    </svg>
                    Verified
                  </span>
                {:else}
                  <span class="pending-badge">Verification pending</span>
                {/if}
              </div>
              <h3><a href="/masjid/{masjid.slug}" data-testid="link-directory-masjid-name-{masjid.id}">{masjid.name}</a></h3>
              <p class="card-location">
                <CountryLocation city={masjid.city} country={masjid.country} />
              </p>
              {#if masjid.address}<p class="card-address">{masjid.address}</p>{/if}
              <div class="card-footer">
                {#if nearbyCoords && masjid.distanceKm !== null}
                  <span class="distance">
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <circle cx="8" cy="8" r="5.7"></circle>
                      <circle cx="8" cy="8" r="1.5"></circle>
                    </svg>
                    {masjid.distanceKm < 10 ? masjid.distanceKm.toFixed(1) : Math.round(masjid.distanceKm)} km away
                  </span>
                {/if}
                <div class="card-footer-actions">
                  {#if followAccess === 'signed-in'}
                    {#if followedMasjidIds.includes(masjid.id)}
                      <a class="following-link" href="/following" aria-label="Manage followed masjids">Following</a>
                    {:else}
                      <button
                        type="button"
                        class="follow-button"
                        onclick={() => void followMasjid(masjid)}
                        disabled={followActionId === masjid.id}
                        data-testid="directory-follow-{masjid.id}"
                      >
                        {followActionId === masjid.id ? 'Saving…' : 'Follow'}
                      </button>
                    {/if}
                  {/if}
                  <a class="profile-link" href="/masjid/{masjid.slug}" aria-label="View {masjid.name} profile" data-testid="link-directory-masjid-profile-{masjid.id}">
                    View profile
                    <svg viewBox="0 0 20 20" aria-hidden="true">
                      <path d="M4 10h11M10 5l5 5-5 5"></path>
                    </svg>
                  </a>
                </div>
              </div>
            </article>
          {/each}
        </div>
      {/if}

    </section>
  </div>
</section>

<style>
  .directory {
    min-height: 70vh;
    padding: clamp(32px, 5.2vw, 76px) 0 32px;
    color: var(--color-ink);
    background:
      radial-gradient(ellipse at 82% 6%, rgba(212, 232, 169, 0.34), transparent 29rem),
      var(--color-paper);
  }

  .directory-hero {
    position: relative;
    min-height: auto;
    padding: 18px 0 30px;
    border-bottom: 1px solid var(--color-lime-line);
  }

  .hero-copy { position: relative; z-index: 1; max-width: 740px; }
  h1 {
    margin: 0;
    color: var(--color-forest);
    font-family: var(--font-display);
    font-size: clamp(2.7rem, 6vw, 4.75rem);
    font-weight: 700;
    letter-spacing: -0.075em;
    line-height: 0.98;
  }
  h1 em {
    color: var(--color-accent);
    font-family: var(--font-serif-accent);
    font-weight: 400;
    letter-spacing: -0.055em;
  }
  .hero-intro {
    max-width: 555px;
    margin: 14px 0 0;
    color: var(--color-muted);
    font-size: clamp(0.95rem, 1.2vw, 1.05rem);
    line-height: 1.6;
  }

  .directory-body { padding-top: clamp(26px, 4vw, 42px); }
  .directory-heading { display: flex; align-items: end; justify-content: space-between; gap: 18px; margin-bottom: 20px; }
  h2 { margin: 0; color: var(--color-forest); font-family: var(--font-display); font-size: clamp(1.55rem, 2.7vw, 2.2rem); font-weight: 700; letter-spacing: -0.055em; }
  .result-count { margin: 0 0 3px; color: var(--color-muted); font-size: 0.82rem; }
  .result-count strong { color: var(--color-forest); font-variant-numeric: tabular-nums; }
  .result-count span { color: var(--color-subtle); }
  .filter-panel {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 70px;
    padding: 12px;
    border: 1px solid var(--color-rule);
    border-radius: 18px;
    background: rgba(255, 255, 255, 0.77);
    box-shadow: var(--shadow-xs);
  }
  .search-field, .country-field, .radius-field {
    position: relative;
    display: flex;
    align-items: center;
    min-width: 0;
    height: 44px;
    border-radius: 11px;
    background: var(--color-paper);
  }
  .search-field { flex: 1 1 350px; gap: 10px; padding: 0 13px; }
  .search-field > svg { width: 18px; height: 18px; flex: 0 0 auto; fill: none; stroke: var(--color-subtle); stroke-width: 1.7; }
  .search-field input { width: 100%; min-width: 0; padding: 0; border: 0; outline: 0; background: transparent; color: var(--color-ink); font: inherit; font-size: 0.86rem; }
  .search-field input::placeholder { color: var(--color-subtle); }
  .clear-search { display: grid; flex: 0 0 auto; place-items: center; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: var(--color-muted); cursor: pointer; }
  .clear-search:hover { background: var(--color-paper-2); }
  .clear-search svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.7; }
  .country-field { flex: 0 1 178px; }
  .country-field select, .radius-field select {
    width: 100%;
    height: 100%;
    appearance: none;
    padding: 0 36px 0 13px;
    border: 0;
    outline: 0;
    border-radius: inherit;
    background: transparent;
    color: var(--color-ink-2);
    font: inherit;
    font-size: 0.81rem;
    cursor: pointer;
  }
  .select-chevron { position: absolute; right: 12px; width: 15px; height: 15px; pointer-events: none; fill: none; stroke: var(--color-muted); stroke-width: 1.5; }
  .nearby-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    flex: 0 0 auto;
    min-height: 44px;
    padding: 0 16px;
    border: 1px solid var(--color-forest);
    border-radius: 11px;
    background: var(--color-forest);
    color: var(--color-lime);
    font: inherit;
    font-size: 0.8rem;
    font-weight: 700;
    cursor: pointer;
    transition: background-color var(--dur-short) var(--ease-out), transform var(--dur-short) var(--ease-out);
  }
  .nearby-button:hover:not(:disabled) { transform: translateY(-1px); background: var(--color-forest-2); }
  .nearby-button:disabled { cursor: progress; opacity: 0.72; }
  .nearby-button svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.45; }
  .nearby-button.nearby-active { background: var(--color-accent); }
  .filter-divider { width: 1px; height: 27px; flex: 0 0 auto; background: var(--color-rule); }
  .verified-toggle { display: inline-flex; align-items: center; gap: 8px; flex: 0 0 auto; color: var(--color-ink-2); font-size: 0.78rem; font-weight: 600; cursor: pointer; white-space: nowrap; }
  .verified-toggle input { position: absolute; width: 1px; height: 1px; opacity: 0; }
  .verified-toggle input:focus-visible + .toggle-ui { outline: 3px solid var(--color-focus); outline-offset: 3px; }
  .toggle-ui { position: relative; width: 33px; height: 19px; border: 1px solid var(--color-rule-2); border-radius: 20px; background: var(--color-paper-2); transition: background-color var(--dur-short) var(--ease-out); }
  .toggle-ui::after { position: absolute; top: 2px; left: 2px; width: 13px; height: 13px; border-radius: 50%; background: var(--color-surface); box-shadow: 0 1px 2px rgba(7, 34, 27, 0.2); content: ''; transition: transform var(--dur-short) var(--ease-out); }
  .verified-toggle input:checked + .toggle-ui { border-color: var(--color-forest); background: var(--color-forest); }
  .verified-toggle input:checked + .toggle-ui::after { transform: translateX(14px); background: var(--color-lime); }
  .radius-field { flex: 0 0 136px; height: 37px; background: var(--color-lime-soft); }
  .radius-field > span { padding-left: 11px; color: var(--color-muted); font-size: 0.72rem; }
  .radius-field select { padding-left: 7px; font-size: 0.76rem; font-weight: 700; }
  .radius-field .select-chevron { right: 8px; width: 13px; height: 13px; }
  .clear-location { min-height: 36px; padding: 0 9px; border: 0; border-radius: 8px; background: transparent; color: var(--color-muted); font: inherit; font-size: 0.72rem; cursor: pointer; white-space: nowrap; }
  .clear-location:hover { background: var(--color-paper-2); color: var(--color-forest); }
  .location-message { display: flex; align-items: flex-start; gap: 8px; margin: 12px 0 0; color: var(--color-muted); font-size: 0.78rem; line-height: 1.5; }
  .location-message svg { width: 17px; height: 17px; flex: 0 0 auto; margin-top: 1px; fill: none; stroke: var(--color-accent); stroke-width: 1.5; }

  .listing-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; margin-top: 22px; }
  .masjid-card {
    position: relative;
    display: flex;
    min-width: 0;
    min-height: 238px;
    flex-direction: column;
    padding: 20px 21px 17px;
    overflow: hidden;
    border: 1px solid var(--color-rule);
    border-radius: 17px;
    background: var(--color-surface);
    box-shadow: 0 2px 8px rgba(7, 34, 27, 0.025);
    animation: rise-in 420ms var(--ease-out) both;
    animation-delay: calc(var(--card-index, 0) * 35ms);
    transition: border-color var(--dur-short) var(--ease-out), box-shadow var(--dur-short) var(--ease-out), transform var(--dur-short) var(--ease-out);
  }
  .masjid-card::before { position: absolute; top: 0; left: 20px; width: 30px; height: 2px; background: var(--color-lime-line); content: ''; transition: width var(--dur-short) var(--ease-out); }
  .masjid-card:hover { transform: translateY(-3px); border-color: var(--color-lime-line); box-shadow: var(--shadow-md); }
  .masjid-card:hover::before { width: 58px; }
  .card-topline { display: flex; align-items: center; justify-content: flex-end; gap: 8px; min-height: 22px; }
  .verified-badge, .pending-badge { display: inline-flex; align-items: center; gap: 5px; padding: 5px 8px; border-radius: 20px; font-size: 0.63rem; font-weight: 700; white-space: nowrap; }
  .verified-badge { background: var(--color-lime-soft); color: var(--color-forest); }
  .verified-badge svg { width: 13px; height: 13px; fill: none; stroke: var(--color-accent); stroke-width: 2; }
  .pending-badge { border: 1px solid var(--color-rule); color: var(--color-muted); }
  .masjid-card h3 { margin: 19px 0 6px; font-family: var(--font-display); font-size: 1.15rem; font-weight: 700; letter-spacing: -0.04em; line-height: 1.25; }
  .masjid-card h3 a { color: var(--color-forest); text-decoration: none; }
  .masjid-card h3 a:hover { color: var(--color-accent); text-decoration: underline; text-underline-offset: 3px; }
  .card-location { margin: 0; font-size: 0.77rem; }
  .card-address { display: -webkit-box; margin: 10px 0 18px; overflow: hidden; color: var(--color-muted); font-size: 0.77rem; line-height: 1.55; line-clamp: 2; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  .card-footer { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: auto; padding-top: 12px; border-top: 1px solid var(--color-paper-2); }
  .card-footer-actions { display:flex; align-items:center; justify-content:flex-end; gap:12px; min-width:0; }
  .follow-button { min-height:34px; padding:0 11px; border:1px solid var(--color-lime-line); border-radius:var(--radius-pill); background:var(--color-lime-soft); color:var(--color-forest); font:inherit; font-size:.72rem; font-weight:750; cursor:pointer; }
  .follow-button:hover:not(:disabled) { background:var(--color-lime); }
  .follow-button:disabled { cursor:progress; opacity:.7; }
  .following-link { color:var(--color-muted); font-size:.7rem; font-weight:700; text-decoration:underline; text-underline-offset:3px; }
  .follow-action-message { margin:12px 0 0; padding:10px 12px; border-radius:var(--radius-sm); background:var(--color-accent-soft); color:var(--color-accent); font-size:var(--text-xs); line-height:1.5; }
  .distance { display: inline-flex; align-items: center; gap: 5px; color: var(--color-muted); font-size: 0.69rem; }
  .distance svg { width: 14px; height: 14px; fill: none; stroke: var(--color-accent); stroke-width: 1.4; }
  .profile-link { display: inline-flex; align-items: center; gap: 6px; color: var(--color-accent); font-size: 0.75rem; font-weight: 700; text-decoration: none; }
  .profile-link svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.6; transition: transform var(--dur-short) var(--ease-out); }
  .profile-link:hover { text-decoration: underline; text-underline-offset: 3px; }
  .profile-link:hover svg { transform: translateX(3px); }
  .state-card { display: flex; align-items: center; gap: 18px; margin-top: 22px; padding: 25px; border: 1px solid var(--color-rule); border-radius: 17px; background: var(--color-surface); }
  .state-icon { display: grid; width: 46px; height: 46px; flex: 0 0 auto; place-items: center; border-radius: 14px; background: var(--color-paper-2); color: var(--color-accent); }
  .state-icon svg { width: 23px; height: 23px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
  .error-icon { background: var(--color-amber-soft); color: var(--color-amber); }
  .state-card h3 { margin: 0; color: var(--color-forest); font-family: var(--font-display); font-size: 1.08rem; letter-spacing: -0.03em; }
  .state-card p { margin: 5px 0 0; color: var(--color-muted); font-size: 0.82rem; line-height: 1.55; }
  .retry-button { margin-top: 12px; padding: 7px 12px; border: 1px solid var(--color-lime-line); border-radius: 20px; background: var(--color-lime-soft); color: var(--color-forest); font: inherit; font-size: 0.75rem; font-weight: 700; cursor: pointer; }
  .retry-button:hover { background: var(--color-lime); }
  .empty-mascot { display: grid; width: 64px; height: 64px; flex: 0 0 auto; place-items: center; border-radius: 20px; background: var(--color-lime-soft); }
  .skeleton-card { min-height: 238px; padding: 20px 21px 17px; border: 1px solid var(--color-rule); border-radius: 17px; background: var(--color-surface); }
  .skeleton-head { display: flex; align-items: center; justify-content: space-between; }
  .skeleton-head span, .skeleton-head i, .skeleton-line, .skeleton-foot { display: block; border-radius: 20px; background: linear-gradient(90deg, var(--color-paper-2), #f5f8f1, var(--color-paper-2)); background-size: 200% 100%; animation: shimmer 1.6s ease-in-out infinite; }
  .skeleton-head span { width: 22px; height: 12px; }
  .skeleton-head i { width: 100px; height: 22px; }
  .skeleton-line { height: 10px; }
  .skeleton-title { width: 68%; height: 17px; margin-top: 26px; }
  .skeleton-location { width: 42%; margin-top: 12px; }
  .skeleton-address { width: 82%; margin-top: 17px; }
  .skeleton-foot { width: 100%; height: 26px; margin-top: 34px; }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }

  :global(.directory button:focus-visible), :global(.directory a:focus-visible), :global(.directory input:focus-visible), :global(.directory select:focus-visible) {
    outline: 3px solid var(--color-focus);
    outline-offset: 3px;
  }
  .search-field:focus-within, .country-field:focus-within, .radius-field:focus-within { box-shadow: 0 0 0 2px var(--color-lime-line); }

  @keyframes rise-in { from { opacity: 0; transform: translateY(9px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }

  @media (max-width: 980px) {
    .filter-panel { flex-wrap: wrap; }
    .search-field { flex-basis: calc(100% - 204px); }
    .country-field { flex: 1 1 170px; }
    .filter-divider { display: none; }
    .listing-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 640px) {
    .directory { padding-top: 29px; }
    .directory-hero { display: block; min-height: auto; padding: 12px 0 29px; }
    .hero-copy { max-width: 100%; }
    h1 { font-size: clamp(3rem, 14vw, 4.5rem); }
    .hero-intro { max-width: 440px; margin-top: 16px; font-size: 0.95rem; }
    .directory-body { padding-top: 32px; }
    .directory-heading { align-items: flex-end; margin-bottom: 16px; }
    .result-count { flex: 0 0 auto; font-size: 0.72rem; }
    .filter-panel { align-items: stretch; gap: 9px; padding: 10px; border-radius: 15px; }
    .search-field { flex: 1 1 100%; }
    .country-field { flex: 1 1 calc(50% - 5px); }
    .nearby-button { flex: 1 1 calc(50% - 5px); }
    .verified-toggle { flex: 1 1 auto; min-height: 38px; }
    .radius-field { flex: 0 0 136px; }
    .clear-location { flex: 1 1 100%; text-align: left; }
    .listing-grid { grid-template-columns: minmax(0, 1fr); gap: 11px; margin-top: 15px; }
    .masjid-card { min-height: 213px; padding: 18px 18px 15px; }
    .masjid-card h3 { margin-top: 15px; }
    .skeleton-card { min-height: 213px; }
    .state-card { align-items: flex-start; gap: 12px; padding: 18px; }
    .state-icon { width: 40px; height: 40px; }
    .empty-mascot { width: 50px; height: 50px; border-radius: 15px; }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { scroll-behavior: auto !important; animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; }
  }
</style>
