<script lang="ts">
  import { onMount } from 'svelte'
  import { apiFetch, formatMoney } from '$lib/api'
  import { reveal } from '$lib/actions/reveal'
  import Mascot from '$lib/components/Mascot.svelte'
  import LaunchGoodLogo from '$lib/components/LaunchGoodLogo.svelte'
  import NightStrip, { type NightStripDay } from '$lib/components/NightStrip.svelte'
  import OsmMap, { type MapPin } from '$lib/components/OsmMap.svelte'
  import CountryLocation from '$lib/components/CountryLocation.svelte'

  interface MasjidRow {
    id: string
    name: string
    slug: string
    country: string
    city: string
    lat: number
    lng: number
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
  let ramadanFundraisers = $state<CommunityEventRow[]>([])
  let launchGoodCampaigns = $state<LaunchGoodCampaignRow[]>([])
  let feedFilter = $state<string>('all')
  let loading = $state(true)
  let feedLoading = $state(true)
  let ramadanLoading = $state(true)
  let launchGoodLoading = $state(true)
  let feedError = $state('')
  let ramadanError = $state('')
  let lgError = $state('')
  let error = $state('')
  let launchGoodQuery = $state('')
  let launchGoodCategory = $state('')
  let launchGoodCountry = $state('')
  let launchGoodZakatOnly = $state(false)
  let query = $state('')
  let selectedCity = $state('')
  let locationBusy = $state(false)
  let locationStatus = $state('')
  let nearbyMode = $state<'device' | 'city' | null>(null)
  let detectedCountry = $state('')
  let countryCities = $state<string[]>([])

  const eventTypeLabel: Record<string, string> = {
    urgent_need: 'Masjid need',
    iftar_fund: 'Iftar fund',
    fundraiser: 'Fundraiser',
    community: 'Community event',
    volunteer_drive: 'Volunteer drive',
  }

  const heroArches = [
    {
      src: '/images/hero-arch-1.jpg',
      alt: 'Ramadan iftar dates and brass trays prepared in warm dusk light',
      tier: 'outer',
    },
    {
      src: '/images/hero-arch-2.jpg',
      alt: 'Sunlit historic masjid limestone arches and courtyard colonnade',
      tier: 'mid',
    },
    {
      src: '/images/home-banner.jpg',
      alt: 'Masjid courtyard illuminated at dusk during community iftar gathering',
      tier: 'center',
    },
    {
      src: '/images/hero-arch-4.jpg',
      alt: 'Community volunteers preparing and sharing evening iftar meals',
      tier: 'mid',
    },
    {
      src: '/images/hero-arch-5.jpg',
      alt: 'Serene lantern-lit masjid prayer hall with geometric carpet details',
      tier: 'outer',
    },
  ]

  function formatCityName(city: string): string {
    return city
      .toLocaleLowerCase('en')
      .replace(/(^|[\s-])\p{L}/gu, (letter) => letter.toLocaleUpperCase('en'))
  }

  function formatCountryName(country: string): string {
    try {
      return new Intl.DisplayNames(['en'], { type: 'region' }).of(country) ?? country
    } catch {
      return country
    }
  }

  function formatLaunchGoodCategory(category: string): string {
    return category
      .replaceAll('-', ' ')
      .split(' ')
      .map((word) => word ? `${word[0].toLocaleUpperCase()}${word.slice(1)}` : '')
      .join(' ')
  }

  function formatLaunchGoodLocation(campaign: LaunchGoodCampaignRow): string {
    const location = campaign.location?.trim() ?? ''
    const country = campaign.country?.trim() ? formatCountryName(campaign.country.trim()) : ''
    if (!location) return country
    if (!country || location.toLocaleLowerCase().includes(country.toLocaleLowerCase())) return location
    return `${location}, ${country}`
  }

  async function loadMasjids(
    params: { q?: string; city?: string; lat?: number; lng?: number } = {},
  ): Promise<boolean> {
    loading = true
    error = ''
    let succeeded = false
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
      succeeded = true
    } catch (err) {
      error = err instanceof Error ? err.message : 'Failed to load masjids.'
    } finally {
      loading = false
    }
    return succeeded
  }

  async function loadDiscovery(filter = 'all') {
    feedFilter = filter
    feedLoading = true
    feedError = ''
    const typeParam = filter === 'all' ? '' : `?type=${encodeURIComponent(filter)}`
    try {
      const result = await apiFetch<CommunityEventRow[]>(`/v1/events${typeParam}`)
      feed = result.data
    } catch (err) {
      feed = []
      feedError = err instanceof Error ? err.message : 'Could not load OMN community posts.'
    } finally {
      feedLoading = false
    }
  }

  async function loadLaunchGoodCampaigns() {
    launchGoodLoading = true
    lgError = ''
    try {
      const result = await apiFetch<LaunchGoodCampaignRow[]>('/v1/launchgood/campaigns')
      launchGoodCampaigns = result.data
    } catch (err) {
      launchGoodCampaigns = []
      lgError = err instanceof Error ? err.message : 'Could not load featured LaunchGood campaigns.'
    } finally {
      launchGoodLoading = false
    }
  }

  function clearLaunchGoodFilters() {
    launchGoodQuery = ''
    launchGoodCategory = ''
    launchGoodCountry = ''
    launchGoodZakatOnly = false
  }

  async function loadRamadanFundraisers() {
    ramadanLoading = true
    ramadanError = ''
    try {
      const res = await apiFetch<CommunityEventRow[]>('/v1/events?type=iftar_fund')
      ramadanFundraisers = res.data.filter((event) => event.type === 'iftar_fund')
    } catch (err) {
      ramadanFundraisers = []
      ramadanError =
        err instanceof Error ? err.message : 'Could not load Ramadan iftar fundraisers.'
    } finally {
      ramadanLoading = false
    }
  }

  function scrollToRamadanFundraisers(event: MouseEvent) {
    event.preventDefault()
    const section = document.getElementById('ramadan-fundraisers')
    if (!section) return
    window.history.replaceState(null, '', '#ramadan-fundraisers')
    section.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function handleSearch(e: SubmitEvent) {
    e.preventDefault()
    nearbyMode = null
    locationStatus = ''
    loadMasjids({ q: query.trim(), city: selectedCity })
  }

  function pickCity(city: string) {
    selectedCity = city
    nearbyMode = 'city'
    locationStatus = `Showing masjids in ${city}, ${detectedCountry}.`
    void loadMasjids({ q: query.trim(), city })
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      countryCities = []
      detectedCountry = ''
      nearbyMode = null
      locationStatus = 'Location is unavailable in this browser. Search for a masjid or city instead.'
      document.getElementById('shortages')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
    locationBusy = true
    locationStatus = 'Requesting your location for nearby results and country-specific city suggestions…'
    countryCities = []
    detectedCountry = ''
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        selectedCity = ''
        nearbyMode = 'device'
        const { latitude: lat, longitude: lng } = pos.coords
        const [masjidResult, countryResult] = await Promise.allSettled([
          loadMasjids({ q: query.trim(), lat, lng }),
          apiFetch<{ country: string; cities: string[] }>('/v1/masjids/nearby-cities', {
            method: 'POST',
            body: JSON.stringify({ lat, lng }),
          }),
        ])
        locationBusy = false
        const masjidsLoaded = masjidResult.status === 'fulfilled' && masjidResult.value
        if (countryResult.status === 'fulfilled') {
          detectedCountry = countryResult.value.data.country
          countryCities = countryResult.value.data.cities
          if (!masjidsLoaded) {
            locationStatus = `Country detected as ${detectedCountry}, but nearby masjids could not load. Search by masjid or city instead.`
          } else if (countryCities.length === 0) {
            locationStatus = `Country detected as ${detectedCountry}. No cities with listed masjids are available yet. Your location is used for this search only and is not saved to your profile.`
          } else {
            locationStatus = `Nearby results are sorted by distance. Country detected as ${detectedCountry}; city suggestions are based on OMN listings. Your location is not saved to your profile.`
          }
        } else if (masjidsLoaded) {
          locationStatus = 'Nearby masjids are sorted by distance, but OpenStreetMap could not identify your country. Search by masjid or city instead; your location is not saved to your profile.'
        } else {
          locationStatus = 'Nearby results and country suggestions could not load. Search by masjid or city instead.'
        }
        document.getElementById('shortages')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      },
      (positionError) => {
        locationBusy = false
        nearbyMode = null
        countryCities = []
        detectedCountry = ''
        locationStatus =
          positionError.code === positionError.PERMISSION_DENIED
            ? 'Location permission was declined. Search by masjid or city instead.'
            : 'We could not get your location. Search by masjid or city instead.'
        document.getElementById('shortages')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    )
  }

  onMount(() => {
    const initialSection = ['#campaigns', '#launchgood-campaigns', '#ramadan-fundraisers', '#shortages'].find(
      (sectionId) => sectionId === window.location.hash,
    )

    const pageDataReady = Promise.all([
      loadMasjids(),
      loadDiscovery('all'),
      loadLaunchGoodCampaigns(),
      loadRamadanFundraisers(),
    ])

    if (initialSection) {
      const scrollToInitialSection = () =>
        requestAnimationFrame(() =>
          document.getElementById(initialSection.slice(1))?.scrollIntoView({ block: 'start' }),
        )
      scrollToInitialSection()
      void pageDataReady.then(() => window.setTimeout(scrollToInitialSection, 50))
    }
  })

  const totalTonightShortage = $derived(
    masjids.reduce((acc, m) => acc + (m.tonightShortageMinor || 0), 0),
  )
  const verifiedMasjidCount = $derived(masjids.filter((m) => m.verified).length)
  const launchGoodCategories = $derived(
    [...new Set(launchGoodCampaigns.flatMap((campaign) => campaign.categories))].sort((a, b) =>
      a.localeCompare(b),
    ),
  )
  const launchGoodCountries = $derived(
    [
      ...new Set(
        launchGoodCampaigns
          .map((campaign) => campaign.country?.trim())
          .filter((country): country is string => Boolean(country)),
      ),
    ].sort((a, b) => formatCountryName(a).localeCompare(formatCountryName(b))),
  )
  const filteredLaunchGoodCampaigns = $derived(
    launchGoodCampaigns.filter((campaign) => {
      const search = launchGoodQuery.trim().toLocaleLowerCase()
      const searchableText = [
        campaign.name,
        campaign.tagline ?? '',
        campaign.organization?.name ?? '',
        campaign.creatorName ?? '',
        campaign.location ?? '',
        campaign.country ?? '',
        campaign.country ? formatCountryName(campaign.country) : '',
        campaign.categories.join(' '),
      ]
        .join(' ')
        .toLocaleLowerCase()
      return (
        (!search || searchableText.includes(search)) &&
        (!launchGoodCategory || campaign.categories.includes(launchGoodCategory)) &&
        (!launchGoodCountry || campaign.country === launchGoodCountry) &&
        (!launchGoodZakatOnly || campaign.zakatVerified)
      )
    }),
  )
  const masjidPins = $derived<MapPin[]>(
    masjids
      .filter(
        (masjid) =>
          Number.isFinite(masjid.lat) &&
          Number.isFinite(masjid.lng) &&
          masjid.lat >= -90 &&
          masjid.lat <= 90 &&
          masjid.lng >= -180 &&
          masjid.lng <= 180,
      )
      .map((masjid) => ({
        id: masjid.id,
        name: masjid.name,
        slug: masjid.slug,
        lat: masjid.lat,
        lng: masjid.lng,
        subtitle: `${formatCityName(masjid.city)}, ${masjid.country}`,
        verified: masjid.verified,
      })),
  )
  const masjidMapCenter = $derived<[number, number]>(
    masjidPins.length > 0
      ? [masjidPins[0]!.lat, masjidPins[0]!.lng]
      : [20.5937, 78.9629],
  )
</script>

<!-- Soft Moss Lime Hero with Forest-Frame Masjid Photography -->
<section class="hero-sanctuary">
  <div class="hero-ambient" aria-hidden="true"></div>
  <div class="hero-chevron-bg" aria-hidden="true"></div>

  <div class="container hero-stage">
    <div class="hero-copy-center">
      <h1>
        <span class="hero-heading-line">Support local and global</span>
        {' '}
        <span class="hero-heading-line">masjids and <em class="hero-serif-lime">trusted campaigns</em></span>
        <span class="hero-purpose">
          <span class="hero-purpose-prefix">for the sake of</span>
          <span class="hero-allah">Allah</span>
        </span>
      </h1>

      <p class="hero-lead">
        Cover tonight’s Ramadan iftar gaps and local masjid needs directly, alongside staff-curated
        <span class="launchgood-inline"><LaunchGoodLogo width={92} compact officialLink /></span>
        campaigns.
      </p>

      <div class="hero-actions">
        <button
          type="button"
          class="btn btn-lime btn-pill hero-cta-primary"
          onclick={useMyLocation}
          disabled={locationBusy}
        >
          <span>{locationBusy ? 'Finding nearby masjids…' : 'Find a masjid near me'}</span>
          <span class="btn-arrow-circle" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4">
              <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
              <circle cx="12" cy="10" r="2.5" />
            </svg>
          </span>
        </button>

        <a
          href="#ramadan-fundraisers"
          class="hero-ghost-link"
          onclick={scrollToRamadanFundraisers}
        >
          <span>Support Ramadan fundraisers</span>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M5 12h14M13 5l7 7-7 7" />
          </svg>
        </a>
      </div>
    </div>

    <!-- 5-Column Arched Photographic Arcade with Floating Stat Pills -->
    <div class="hero-arcade-wrap">
      <div class="float-pill float-pill-lime" aria-label="Tonight's open masjid gap">
        <span class="float-pill-icon" aria-hidden="true">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
          </svg>
        </span>
        <div>
          <strong class="num">{formatMoney(totalTonightShortage, 'INR')}</strong>
          <span>Tonight’s open gap</span>
        </div>
      </div>

      <div class="float-pill float-pill-white" aria-label="Verified masjids listed">
        <div class="float-dots" aria-hidden="true">
          <span class="fdot fdot-1"></span>
          <span class="fdot fdot-2"></span>
          <span class="fdot fdot-3"></span>
        </div>
        <div>
          <strong class="num">{verifiedMasjidCount} verified</strong>
          <span>Direct to masjid trusts</span>
        </div>
      </div>

      <div class="hero-arcade">
        {#each heroArches as arch, idx}
          <figure class="arch-card arch-{arch.tier}" style="--arch-idx: {idx}">
            <img
              src={arch.src}
              alt={arch.alt}
              fetchpriority={arch.tier === 'center' ? 'high' : 'auto'}
              loading={arch.tier === 'center' ? 'eager' : 'lazy'}
            />
          </figure>
        {/each}
      </div>
    </div>
  </div>
</section>

<!-- Donatly-Inspired 60/30/10 Bento Impact Strip -->
<section class="bento-strip" aria-label="Network summary">
  <div class="container">
    <div class="bento-grid">
      <div class="bento-card bento-forest" use:reveal={{ delay: 0 }}>
        <span class="bento-kicker">LIVE COVERAGE</span>
        <span class="bento-value num">{formatMoney(totalTonightShortage, 'INR')}</span>
        <span class="bento-label">Tonight’s open masjid gap across active funds</span>
      </div>

      <div class="bento-card bento-white" use:reveal={{ delay: 70 }}>
        <span class="bento-kicker bento-kicker-muted">VERIFIED DIRECTORY</span>
        <span class="bento-value bento-value-dark num">{verifiedMasjidCount}</span>
        <span class="bento-label bento-label-muted">Human-verified masjids listed on OMN</span>
      </div>

      <div class="bento-card bento-lime" use:reveal={{ delay: 140 }}>
        <span class="bento-kicker bento-kicker-dark">ZERO MIDDLEMAN</span>
        <span class="bento-value bento-value-dark">Direct to verified trusts</span>
        <span class="bento-label bento-label-dark">OMN never holds donor funds — every rupee goes straight to the masjid.</span>
      </div>

      <div class="bento-card bento-action" use:reveal={{ delay: 210 }}>
        <span class="bento-kicker bento-kicker-muted">MASJID COMMITTEES</span>
        <span class="bento-action-title">Manage your masjid profile &amp; needs</span>
        <a href="/dashboard" class="btn btn-primary btn-sm btn-pill bento-cta">
          <span>Register or post a need</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
            <path d="M5 12h14M13 5l7 7-7 7" />
          </svg>
        </a>
      </div>
    </div>
  </div>
</section>

<!-- Masjid needs and community events -->
<section id="campaigns" class="section campaigns-section">
  <div class="container">
    <div class="section-top" use:reveal>
      <div>
        <h2>Fundraising &amp; community needs</h2>
        <p class="muted section-sub">
          Browse needs, fundraisers, and community events posted by masjids.
        </p>
      </div>
      <div class="section-actions">
        <a href="/discover" class="btn btn-sm btn-pill">Discover all</a>
        <a href="/dashboard" class="btn btn-primary btn-sm btn-pill">Post a masjid need</a>
        <a href="#launchgood-campaigns" class="btn btn-sm btn-pill" aria-label="Jump to LaunchGood campaigns">
          <LaunchGoodLogo width={72} compact />
          campaigns
        </a>
      </div>
    </div>

    <div class="chip-row" role="tablist" aria-label="Filter masjid posts" use:reveal={{ delay: 60 }}>
      {#each [
        { id: 'all', label: 'All' },
        { id: 'urgent_need', label: 'Masjid needs' },
        { id: 'iftar_fund', label: 'Iftar funds' },
        { id: 'community', label: 'Events' },
        { id: 'volunteer_drive', label: 'Volunteers' },
      ] as tab}
        <button
          type="button"
          role="tab"
          aria-selected={feedFilter === tab.id}
          class="filter-chip"
          class:active={feedFilter === tab.id}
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

    {#if feedLoading}
      <div class="feed-grid" aria-label="Loading masjid posts">
        {#each [1, 2, 3] as _}
          <div class="feed-skeleton" aria-hidden="true"></div>
        {/each}
      </div>
    {:else if feed.length === 0}
      <div class="panel empty-state">
        <Mascot variant="badge" size={44} />
        <h3>No masjid posts in this view</h3>
        <p class="muted">Looking for a way to help? Explore masjids and current community needs.</p>
        {#if feedFilter !== 'all'}
          <button type="button" class="btn btn-primary btn-sm btn-pill" onclick={() => loadDiscovery('all')}>Show all</button>
        {/if}
      </div>
    {:else}
      <div class="feed-grid">
        {#each feed as item, i (item.id)}
          <article class="feed-card" data-testid="community-post-{item.id}" use:reveal={{ delay: (i % 3) * 65 }}>
            <a href="/events/{item.id}" class="card-image-link" aria-label="View {item.title}">
              {#if item.imageUrl}
                <img class="card-image" src={item.imageUrl} alt="" loading="lazy" />
              {:else}
                <div class="image-fallback" aria-label="No image provided">
                  <Mascot variant="badge" size={46} tone="lime" />
                  <span>{eventTypeLabel[item.type] ?? 'Community post'}</span>
                </div>
              {/if}
              <div class="card-floating-badges">
                <span class="badge badge-forest">OMN Direct</span>
                <span class="badge badge-glass">{eventTypeLabel[item.type] ?? item.type}</span>
              </div>
            </a>

            <div class="card-content">
              <div class="card-org">
                <a href="/masjid/{item.masjidSlug}" class="org-link">{item.masjidName}</a>
                <span class="org-sep" aria-hidden="true">·</span>
                <CountryLocation city={item.masjidCity} country={item.masjidCountry} />
              </div>

              <h3><a href="/events/{item.id}">{item.title}</a></h3>

              {#if item.description}
                <p class="muted card-description">
                  {item.description.slice(0, 120)}{item.description.length > 120 ? '…' : ''}
                </p>
              {/if}

              <div class="card-bottom">
                {#if item.funding && item.funding.goalMinor > 0}
                  <div class="event-funding">
                    <div class="funding-top-row">
                      <span class="num card-amount">{formatMoney(item.funding.confirmedMinor, item.funding.currency)} raised</span>
                      <span class="funding-pct num">{Math.min(100, Math.max(0, item.funding.fundedPercentage))}%</span>
                    </div>
                    <div
                      class="progress-track"
                      role="progressbar"
                      aria-label="{Math.min(100, Math.max(0, item.funding.fundedPercentage))}% of target confirmed"
                      aria-valuenow={Math.min(100, Math.max(0, item.funding.fundedPercentage))}
                      aria-valuemin="0"
                      aria-valuemax="100"
                    >
                      <div class="progress-fill" style="width: {Math.min(100, Math.max(0, item.funding.fundedPercentage))}%;"></div>
                    </div>
                    <div class="card-metric-row">
                      <span class="muted card-flow-hint">Goal {formatMoney(item.funding.goalMinor, item.funding.currency)}</span>
                      <span class="muted card-flow-hint">Direct to masjid</span>
                    </div>
                    {#if item.funding.pendingMinor > 0}
                      <p class="pending-funding">{formatMoney(item.funding.pendingMinor, item.funding.currency)} awaiting masjid confirmation</p>
                    {/if}
                  </div>
                {:else}
                  <div class="card-metric-row">
                    <span class="num card-amount">
                      {item.goalMinor > 0 ? `Target ${formatMoney(item.goalMinor, item.currency)}` : 'Open target'}
                    </span>
                    <span class="muted card-flow-hint">Direct to masjid</span>
                  </div>
                {/if}

                <a class="btn btn-primary btn-sm btn-pill card-cta" href="/events/{item.id}">
                  <span>Open &amp; give directly</span>
                  <svg class="cta-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
                    <path d="M5 12h14M13 5l7 7-7 7" />
                  </svg>
                </a>
              </div>
            </div>
          </article>
        {/each}

      </div>

    {/if}
  </div>
</section>

<!-- Separate public search and filters for staff-featured LaunchGood campaigns -->
<section id="launchgood-campaigns" class="section launchgood-section" aria-labelledby="launchgood-section-title">
  <div class="container">
    <div class="section-top launchgood-section-top" use:reveal>
      <div>
        <div class="launchgood-section-title">
          <LaunchGoodLogo width={136} officialLink />
          <h2 id="launchgood-section-title">campaigns</h2>
        </div>
        <p class="muted section-sub">
          Search and filter campaigns selected by OMN staff. Donations are completed on LaunchGood.
        </p>
      </div>
      <span class="launchgood-count" aria-live="polite">
        {filteredLaunchGoodCampaigns.length} of {launchGoodCampaigns.length} campaigns
      </span>
    </div>

    <form
      class="launchgood-filters"
      role="search"
      aria-label="Search and filter LaunchGood campaigns"
      onsubmit={(event) => event.preventDefault()}
    >
      <label class="launchgood-search">
        <span class="launchgood-sr-only">Search campaigns, causes, or locations</span>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="7"></circle>
          <path d="m16.2 16.2 4.3 4.3"></path>
        </svg>
        <input
          type="search"
          bind:value={launchGoodQuery}
          placeholder="Search campaigns, causes, or locations"
          autocomplete="off"
        />
      </label>

      <label class="launchgood-select">
        <span class="launchgood-sr-only">Filter by cause</span>
        <select bind:value={launchGoodCategory} aria-label="Filter by cause">
          <option value="">All causes</option>
          {#each launchGoodCategories as category (category)}
            <option value={category}>{formatLaunchGoodCategory(category)}</option>
          {/each}
        </select>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"></path></svg>
      </label>

      <label class="launchgood-select">
        <span class="launchgood-sr-only">Filter by country</span>
        <select bind:value={launchGoodCountry} aria-label="Filter by country">
          <option value="">All countries</option>
          {#each launchGoodCountries as country (country)}
            <option value={country}>{formatCountryName(country)}</option>
          {/each}
        </select>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"></path></svg>
      </label>

      <label class="launchgood-zakat-filter">
        <input type="checkbox" bind:checked={launchGoodZakatOnly} />
        <span>Zakat verified</span>
      </label>

      {#if launchGoodQuery || launchGoodCategory || launchGoodCountry || launchGoodZakatOnly}
        <button class="launchgood-clear" type="button" onclick={clearLaunchGoodFilters}>Clear filters</button>
      {/if}
    </form>

    {#if lgError}
      <div class="notice notice-spaced" role="alert">
        <strong>Could not load LaunchGood campaigns</strong>
        <span>{lgError}</span>
        <button class="btn btn-sm btn-pill" type="button" onclick={loadLaunchGoodCampaigns}>Retry</button>
      </div>
    {:else if launchGoodLoading}
      <div class="feed-grid" aria-label="Loading LaunchGood campaigns">
        {#each [1, 2, 3] as _}
          <div class="feed-skeleton" aria-hidden="true"></div>
        {/each}
      </div>
    {:else if launchGoodCampaigns.length === 0}
      <div class="panel empty-state">
        <Mascot variant="badge" size={44} />
        <h3>No featured LaunchGood campaigns yet</h3>
        <p class="muted">Check back soon for campaigns selected by OMN staff.</p>
      </div>
    {:else if filteredLaunchGoodCampaigns.length === 0}
      <div class="panel empty-state">
        <Mascot variant="badge" size={44} />
        <h3>No campaigns match these filters</h3>
        <p class="muted">Try another search or clear a filter to see more campaigns.</p>
        <button class="btn btn-primary btn-sm btn-pill" type="button" onclick={clearLaunchGoodFilters}>
          Clear filters
        </button>
      </div>
    {:else}
      <div class="feed-grid">
        {#each filteredLaunchGoodCampaigns as camp, i (camp.id)}
          <article
            class="feed-card"
            data-testid="launchgood-campaign-{camp.externalId}"
            use:reveal={{ delay: (i % 3) * 65 }}
          >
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
                  <span>Featured on <LaunchGoodLogo width={92} compact /></span>
                </div>
              {/if}
              <div class="card-floating-badges">
                <span class="badge badge-launchgood"><LaunchGoodLogo width={76} compact /></span>
                {#if camp.zakatVerified}
                  <span class="badge badge-zakat">Zakat verified</span>
                {:else if camp.categories[0]}
                  <span class="badge badge-glass">{formatLaunchGoodCategory(camp.categories[0])}</span>
                {/if}
              </div>
            </a>

            <div class="card-content">
              <div class="card-org">
                <span class="org-name">{camp.organization?.name || camp.creatorName || 'LaunchGood Organizer'}</span>
                {#if camp.location || camp.country}
                  <span class="org-sep" aria-hidden="true">·</span>
                  <span class="muted">{formatLaunchGoodLocation(camp)}</span>
                {/if}
              </div>

              <h3>
                <a href={camp.url} target="_blank" rel="noopener noreferrer">{camp.name}</a>
              </h3>

              {#if camp.tagline}
                <p class="muted card-description">
                  {camp.tagline.slice(0, 120)}{camp.tagline.length > 120 ? '…' : ''}
                </p>
              {/if}

              <div class="card-bottom">
                <div class="event-funding">
                  <div class="funding-top-row">
                    <span class="num card-amount">{formatMoney(camp.raised.amountMinor, camp.raised.currency)}</span>
                    <span class="funding-pct num">{Math.min(100, Math.max(0, camp.fundedPercentage))}%</span>
                  </div>
                  <div
                    class="progress-track"
                    role="progressbar"
                    aria-label="{Math.min(100, Math.max(0, camp.fundedPercentage))}% funded"
                    aria-valuenow={Math.min(100, Math.max(0, camp.fundedPercentage))}
                    aria-valuemin="0"
                    aria-valuemax="100"
                  >
                    <div class="progress-fill" style="width: {Math.min(100, Math.max(0, camp.fundedPercentage))}%;"></div>
                  </div>
                  <div class="card-metric-row">
                    {#if camp.goal}
                      <span class="muted card-flow-hint">of {formatMoney(camp.goal.amountMinor, camp.goal.currency)}</span>
                    {:else}
                      <span class="muted card-flow-hint">Active campaign</span>
                    {/if}
                    <span class="muted num card-flow-hint">
                      {camp.donationCount.toLocaleString()} donors{#if camp.daysLeft !== null}, {camp.daysLeft}d left{/if}
                    </span>
                  </div>
                </div>

                <a
                  class="btn btn-sm btn-pill card-cta card-cta-outline"
                  href={camp.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span>Give on</span>
                  <LaunchGoodLogo width={78} compact />
                  <svg class="cta-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                    <path d="M7 17 17 7M7 7h10v10" />
                  </svg>
                </a>
              </div>
            </div>
          </article>
        {/each}
      </div>

      <p class="muted source-footnote">
        Donations are completed on LaunchGood.com. OMN does not process or hold these campaign funds.
      </p>
    {/if}
  </div>
</section>

<!-- Ramadan-only fundraisers, separate from general needs and events -->
<section
  id="ramadan-fundraisers"
  class="section ramadan-section"
  aria-labelledby="ramadan-fundraisers-title"
>
  <div class="container">
    <div class="section-top" use:reveal>
      <div>
        <h2 id="ramadan-fundraisers-title">Ramadan iftar fundraisers</h2>
        <p class="muted section-sub">
          Support Ramadan at a masjid. Only active Ramadan fundraiser posts appear here.
        </p>
      </div>
    </div>

    {#if ramadanLoading}
      <div class="feed-grid" aria-label="Loading Ramadan fundraisers">
        {#each [1, 2, 3] as _}
          <div class="feed-skeleton" aria-hidden="true"></div>
        {/each}
      </div>
    {:else if ramadanError}
      <div class="notice notice-spaced" role="alert">
        <strong>Could not load Ramadan fundraisers</strong>
        <span>{ramadanError}</span>
        <button class="btn btn-sm btn-pill" type="button" onclick={loadRamadanFundraisers}>Retry</button>
      </div>
    {:else if ramadanFundraisers.length === 0}
      <div class="panel empty-state">
        <Mascot variant="badge" size={44} />
        <h3>No active Ramadan fundraisers right now</h3>
        <p class="muted">Check back when verified masjids post their next iftar funds.</p>
      </div>
    {:else}
      <div class="feed-grid">
        {#each ramadanFundraisers as item, i (item.id)}
          <article
            class="feed-card"
            data-testid="ramadan-fundraiser-{item.id}"
            use:reveal={{ delay: (i % 3) * 65 }}
          >
            <a href="/events/{item.id}" class="card-image-link" aria-label="View {item.title}">
              {#if item.imageUrl}
                <img class="card-image" src={item.imageUrl} alt="" loading="lazy" />
              {:else}
                <div class="image-fallback" aria-label="Ramadan fundraiser">
                  <Mascot variant="badge" size={46} tone="lime" />
                  <span>Iftar fund</span>
                </div>
              {/if}
              <div class="card-floating-badges">
                <span class="badge badge-forest">OMN Direct</span>
                <span class="badge badge-glass">Ramadan iftar</span>
              </div>
            </a>

            <div class="card-content">
              <div class="card-org">
                <a href="/masjid/{item.masjidSlug}" class="org-link">{item.masjidName}</a>
                <span class="org-sep" aria-hidden="true">·</span>
                <CountryLocation city={item.masjidCity} country={item.masjidCountry} />
                {#if item.verified}<span class="badge badge-verified">Verified</span>{/if}
              </div>
              <h3><a href="/events/{item.id}">{item.title}</a></h3>
              {#if item.description}
                <p class="muted card-description">
                  {item.description.slice(0, 120)}{item.description.length > 120 ? '…' : ''}
                </p>
              {/if}

              <div class="card-bottom">
                {#if item.funding && item.funding.goalMinor > 0}
                  <div class="event-funding">
                    <div class="funding-top-row">
                      <span class="num card-amount">
                        {formatMoney(item.funding.confirmedMinor, item.funding.currency)} raised
                      </span>
                      <span class="funding-pct num">
                        {Math.min(100, Math.max(0, item.funding.fundedPercentage))}%
                      </span>
                    </div>
                    <div
                      class="progress-track"
                      role="progressbar"
                      aria-label="{item.funding.fundedPercentage}% of target confirmed"
                      aria-valuenow={item.funding.fundedPercentage}
                      aria-valuemin="0"
                      aria-valuemax="100"
                    >
                      <div
                        class="progress-fill"
                        style="width: {Math.min(100, Math.max(0, item.funding.fundedPercentage))}%;"
                      ></div>
                    </div>
                    <div class="card-metric-row">
                      <span class="muted card-flow-hint">
                        Goal {formatMoney(item.funding.goalMinor, item.funding.currency)}
                      </span>
                      <span class="muted card-flow-hint">Direct to masjid</span>
                    </div>
                    {#if item.funding.pendingMinor > 0}
                      <p class="pending-funding">
                        {formatMoney(item.funding.pendingMinor, item.funding.currency)} awaiting masjid confirmation
                      </p>
                    {/if}
                  </div>
                {:else}
                  <div class="card-metric-row">
                    <span class="num card-amount">
                      {item.goalMinor > 0
                        ? `Target ${formatMoney(item.goalMinor, item.currency)}`
                        : 'Open target'}
                    </span>
                    <span class="muted card-flow-hint">Direct to masjid</span>
                  </div>
                {/if}
                <a class="btn btn-primary btn-sm btn-pill card-cta" href="/events/{item.id}">
                  <span>View Ramadan fund</span>
                  <svg class="cta-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
                    <path d="M5 12h14M13 5l7 7-7 7" />
                  </svg>
                </a>
              </div>
            </div>
          </article>
        {/each}
      </div>
    {/if}
  </div>
</section>

<!-- Deep Forest Trust Showcase (30% Secondary Sanctuary Panel + 10% Lime Accents) -->
<section class="section trust-section" aria-labelledby="trust-title">
  <div class="container">
    <div class="trust-sanctuary" use:reveal>
      <div class="trust-sanctuary-header">
        <div class="trust-heading">
          <Mascot variant="badge" size={44} tone="lime" />
          <div>
            <span class="trust-eyebrow">Built for transparency</span>
            <h2 id="trust-title">Clear verification. <em class="serif-accent trust-lime-word">Direct giving.</em></h2>
            <p class="trust-sub">Know what OMN checks, where money goes, and when progress changes.</p>
          </div>
        </div>
        <a class="btn btn-lime btn-pill btn-sm trust-cta-btn" href="/legal">
          <span>Read trust &amp; privacy</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true">
            <path d="M5 12h14M13 5l7 7-7 7" />
          </svg>
        </a>
      </div>

      <div class="trust-grid">
        <article class="trust-card" use:reveal={{ delay: 70 }}>
          <span class="trust-num serif-accent">01</span>
          <h3>What “verified” means</h3>
          <p>OMN staff review the masjid details and submitted evidence, including approved payment information, before marking a profile verified.</p>
          <p class="trust-card-note">Verification is a review of submitted information, not a guarantee of fundraising outcomes.</p>
        </article>
        <article class="trust-card" use:reveal={{ delay: 140 }}>
          <span class="trust-num serif-accent">02</span>
          <h3>Money goes to the masjid</h3>
          <p>Donors send funds using the masjid’s approved payment method. OMN does not process or hold donor funds.</p>
          <p class="trust-card-note">Giving pauses while changed payment details are reviewed.</p>
        </article>
        <article class="trust-card" use:reveal={{ delay: 210 }}>
          <span class="trust-num serif-accent">03</span>
          <h3>Masjid confirms receipt</h3>
          <p>Donors can report a transfer with its payment reference. An authorized masjid member checks it and confirms receipt.</p>
          <p class="trust-card-note">Pending reports stay separate; only confirmed transfers count as raised.</p>
        </article>
      </div>
    </div>
  </div>
</section>

<!-- Masjids Ranked by Tonight's Shortage -->
<section id="shortages" class="section shortages-section">
  <div class="container">
    <div class="section-top" use:reveal>
      <div>
        <h2>{nearbyMode === 'device' ? 'Masjids near you' : 'Find a masjid'}</h2>
        <p class="muted section-sub">
          {nearbyMode === 'device'
            ? 'Sorted by distance from your current location. Open a masjid to review its profile and community needs.'
            : 'Search for a masjid or city, or use Near me to find nearby masjids and city suggestions in your country.'}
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
        <button type="button" class="btn btn-lime btn-sm btn-pill" onclick={useMyLocation} disabled={locationBusy}>
          {locationBusy ? 'Finding…' : 'Near me'}
        </button>
      </form>
    </div>

    {#if nearbyMode && detectedCountry && countryCities.length > 0}
      <div class="city-suggestions" use:reveal={{ delay: 60 }}>
        <div class="city-suggestions-heading">
          <div>
            <p class="muted">Popular in OMN’s directory. Choose one to narrow the results.</p>
          </div>
          <span class="city-suggestion-count">{countryCities.length} cities</span>
        </div>
        <div class="chip-row">
          {#each countryCities as city (city)}
            <button
              type="button"
              class="filter-chip"
              class:active={selectedCity === city}
              onclick={() => pickCity(city)}
            >
              {formatCityName(city)}
            </button>
          {/each}
        </div>
      </div>
    {/if}

    {#if locationStatus}
      <p class="nearby-status" role="status">{locationStatus}</p>
    {/if}

    {#if error}
      <div class="notice notice-spaced">
        <strong>Notice</strong>
        <span>{error}</span>
      </div>
    {/if}

    <section class="directory-map-card" aria-labelledby="directory-map-title">
      <div class="directory-map-heading">
        <div>
          <h3 id="directory-map-title">Masjids on the map</h3>
          <p class="muted">Open a pin to view a masjid profile. Search or use Near me to update the map.</p>
        </div>
        <span class="map-count">{masjidPins.length} locations</span>
      </div>
      <OsmMap pins={masjidPins} center={masjidMapCenter} zoom={5} height="360px" />
      <p class="map-note">
        Map tiles and optional country lookup are provided by OpenStreetMap. Your location is used only for nearby search and country suggestions; OMN does not save it to your profile.
      </p>
    </section>

    {#if loading}
      <p class="muted">Loading masjids…</p>
    {:else if masjids.length === 0}
      <div class="panel empty-masjids">
        <Mascot variant="badge" size={40} />
        <p class="muted">No masjids found for that filter. Try another city or search term.</p>
      </div>
    {:else}
      <div class="table-card" use:reveal={{ delay: 80 }}>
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
                    <span>{formatCityName(m.city)}</span>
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
                    class:btn-lime={m.tonightShortageMinor > 0}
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
  /* =========================================================================
   * HERO SANCTUARY — Soft Moss Lime + Forest Typography + 5 Arched Photos
   * ========================================================================= */
  .hero-sanctuary {
    position: relative;
    background: linear-gradient(142deg, #f0f6e4 0%, #e7f1d3 52%, #f4f8ec 100%);
    color: var(--color-forest);
    padding-top: clamp(34px, 4.8vw, 62px);
    padding-bottom: 0;
    overflow: hidden;
  }

  .hero-ambient {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background:
      radial-gradient(56% 42% at 50% 0%, rgba(255, 255, 255, 0.68) 0%, rgba(255, 255, 255, 0) 70%),
      radial-gradient(40% 50% at 10% 85%, rgba(11, 74, 59, 0.055) 0%, rgba(8, 51, 41, 0) 70%),
      radial-gradient(40% 50% at 90% 85%, rgba(185, 206, 140, 0.28) 0%, rgba(8, 51, 41, 0) 70%);
  }

  .hero-chevron-bg {
    position: absolute;
    inset: 0;
    pointer-events: none;
    opacity: 0.14;
    background-image:
      linear-gradient(135deg, var(--color-forest) 1px, transparent 1px),
      linear-gradient(225deg, var(--color-forest) 1px, transparent 1px);
    background-size: 64px 64px;
    mask-image: radial-gradient(75% 75% at 50% 40%, #000 0%, transparent 100%);
  }

  .hero-stage {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .hero-copy-center {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    max-width: 780px;
    animation: heroFadeUp 680ms var(--ease-out) both;
  }

  .hero-copy-center h1 {
    color: var(--color-forest);
    font-size: var(--text-display);
    font-weight: 800;
    line-height: 1.05;
    max-width: 19ch;
    letter-spacing: -0.035em;
  }

  .hero-heading-line {
    display: inline;
  }

  .hero-serif-lime {
    font-family: var(--font-serif-accent);
    font-style: italic;
    font-weight: 400;
    color: var(--color-forest-2);
    letter-spacing: -0.01em;
    font-size: 1.08em;
    text-decoration: underline;
    text-decoration-color: var(--color-lime-line);
    text-decoration-thickness: 3px;
    text-underline-offset: 8px;
    white-space: nowrap;
  }

  .hero-lead {
    margin-top: var(--space-md);
    font-size: var(--text-lead);
    line-height: 1.55;
    color: var(--color-muted);
    max-width: 54ch;
  }

  .hero-purpose {
    display: block;
    margin-top: 0.12em;
    color: inherit;
    font-style: normal;
  }

  .hero-purpose-prefix {
    display: inline-block;
    white-space: nowrap;
  }

  .hero-allah {
    display: inline-block;
    color: #748f3b;
    font-size: 1.28em;
    font-weight: 800;
    letter-spacing: -0.055em;
    line-height: 0.92;
    vertical-align: -0.04em;
  }

  .hero-actions {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-md);
    margin-top: var(--space-lg);
    flex-wrap: wrap;
  }

  .hero-cta-primary {
    min-height: 52px;
    padding: 8px 10px 8px 24px;
    font-size: var(--text-sm);
    gap: 12px;
  }

  .hero-ghost-link {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 12px 18px;
    border-radius: var(--radius-pill);
    color: var(--color-forest);
    font-size: var(--text-sm);
    font-weight: 600;
    text-decoration: none;
    border: 1px solid rgba(8, 51, 41, 0.22);
    transition:
      background-color var(--dur-short) var(--ease-out),
      border-color var(--dur-short) var(--ease-out),
      color var(--dur-short) var(--ease-out);
  }

  .hero-ghost-link:hover {
    background: var(--color-forest);
    border-color: var(--color-lime);
    color: var(--color-lime);
    text-decoration: none;
  }

  /* 5-Column Stepped Arched Photo Arcade */
  .hero-arcade-wrap {
    position: relative;
    width: 100%;
    margin-top: clamp(32px, 4.5vw, 56px);
    padding-top: 26px;
  }

  .hero-arcade {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    align-items: end;
    gap: clamp(10px, 1.6vw, 20px);
    width: 100%;
  }

  .arch-card {
    margin: 0;
    overflow: hidden;
    border-radius: 999px 999px 0 0;
    border: 3px solid var(--color-forest);
    border-bottom: none;
    background: var(--color-forest-2);
    box-shadow: 0 -10px 32px rgba(5, 35, 28, 0.35);
    animation: archRise 760ms var(--ease-out) calc(var(--arch-idx) * 75ms) both;
    transition: transform var(--dur-short) var(--ease-out), border-color var(--dur-short) var(--ease-out);
  }

  .arch-card:hover {
    transform: translateY(-6px);
    border-color: var(--color-lime-line);
  }

  .arch-card img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: transform 620ms var(--ease-out);
  }

  .arch-card:hover img {
    transform: scale(1.05);
  }

  .arch-outer { height: 215px; }
  .arch-mid { height: 275px; }
  .arch-center { height: 335px; }

  /* Floating Hero Stat Pills (Kindred signature) */
  .float-pill {
    position: absolute;
    z-index: 4;
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 10px 16px;
    border-radius: var(--radius-pill);
    box-shadow: var(--shadow-lg);
    animation: pillFloat 5.5s ease-in-out infinite;
  }

  .float-pill strong {
    display: block;
    font-family: var(--font-display);
    font-size: var(--text-sm);
    font-weight: 800;
    line-height: 1.15;
  }

  .float-pill > div > span {
    display: block;
    font-size: 11px;
    line-height: 1.2;
    opacity: 0.85;
  }

  .float-pill-lime {
    top: 48px;
    left: 2%;
    background: var(--color-forest);
    border: 1px solid var(--color-forest-2);
    color: var(--color-forest-ink);
  }

  .float-pill-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    background: var(--color-lime);
    color: var(--color-forest);
    flex-shrink: 0;
  }

  .float-pill-white {
    top: 48px;
    right: 2%;
    background: var(--color-surface);
    color: var(--color-forest);
    animation-delay: -2.4s;
  }

  .float-dots {
    display: inline-flex;
    align-items: center;
  }

  .fdot {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    border: 2px solid var(--color-surface);
    margin-left: -6px;
  }

  .fdot:first-child { margin-left: 0; }
  .fdot-1 { background: var(--color-forest); }
  .fdot-2 { background: var(--color-accent-bright); }
  .fdot-3 { background: var(--color-lime); }

  @keyframes heroFadeUp {
    from { opacity: 0; transform: translate3d(0, 18px, 0); }
    to { opacity: 1; transform: translate3d(0, 0, 0); }
  }

  @keyframes archRise {
    from { opacity: 0; transform: translate3d(0, 32px, 0); }
    to { opacity: 1; transform: translate3d(0, 0, 0); }
  }

  @keyframes pillFloat {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-6px); }
  }

  /* =========================================================================
   * BENTO IMPACT STRIP — Donatly-inspired 60/30/10 High-Contrast Cards
   * ========================================================================= */
  .bento-strip {
    padding: var(--space-xl) 0 var(--space-md);
  }

  .bento-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-md);
  }

  .bento-card {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 8px;
    padding: 22px 24px;
    border-radius: var(--radius-lg);
    overflow: hidden;
    transition: transform var(--dur-short) var(--ease-out), box-shadow var(--dur-short) var(--ease-out);
  }

  .bento-card:hover {
    transform: translateY(-3px);
    box-shadow: var(--shadow-md);
  }

  .bento-forest {
    background: var(--color-forest);
    color: var(--color-forest-ink);
    border: 1px solid var(--color-forest-2);
  }

  .bento-white {
    background: var(--color-surface);
    color: var(--color-ink);
    border: 1px solid var(--color-rule);
    box-shadow: var(--shadow-sm);
  }

  .bento-lime {
    background: var(--color-lime);
    color: var(--color-lime-ink);
    border: 1px solid var(--color-lime-line);
    box-shadow: var(--shadow-lime);
  }

  .bento-action {
    background: var(--color-paper-2);
    color: var(--color-ink);
    border: 1px solid var(--color-rule);
  }

  .bento-kicker {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: var(--color-lime);
  }

  .bento-kicker-muted { color: var(--color-muted); }
  .bento-kicker-dark { color: var(--color-forest); opacity: 0.78; }

  .bento-value {
    font-family: var(--font-display);
    font-size: clamp(1.35rem, 1.5vw, 1.75rem);
    font-weight: 800;
    line-height: 1.12;
    letter-spacing: -0.025em;
  }

  .bento-value-dark { color: var(--color-forest); }

  .bento-label {
    font-size: var(--text-xs);
    color: var(--color-forest-muted);
    line-height: 1.45;
  }

  .bento-label-muted { color: var(--color-muted); }
  .bento-label-dark { color: var(--color-forest); opacity: 0.85; }

  .bento-action-title {
    font-family: var(--font-display);
    font-size: var(--text-md);
    font-weight: 700;
    color: var(--color-forest);
    line-height: 1.25;
  }

  .bento-cta {
    align-self: flex-start;
    margin-top: 6px;
  }

  /* =========================================================================
   * SECTION HEADERS & FILTER CHIPS
   * ========================================================================= */
  .section-top {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-md);
    flex-wrap: wrap;
    margin-bottom: var(--space-lg);
  }

  .section-sub {
    margin-top: var(--space-xs);
    font-size: var(--text-sm);
    max-width: 60ch;
  }

  .launchgood-section {
    scroll-margin-top: 96px;
    background:
      radial-gradient(60% 70% at 90% 0%, rgba(212, 232, 169, 0.24), transparent 72%),
      var(--color-paper-2);
    border-block: var(--rule-hair) solid var(--color-rule);
  }

  .launchgood-section-title {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .launchgood-section-title h2 {
    margin: 0;
    color: var(--color-forest);
    font-size: clamp(1.8rem, 3vw, 2.5rem);
  }

  .launchgood-count {
    color: var(--color-muted);
    font-size: var(--text-xs);
    font-weight: 700;
    white-space: nowrap;
  }

  .launchgood-filters {
    display: grid;
    grid-template-columns: minmax(220px, 1.5fr) minmax(145px, 0.85fr) minmax(150px, 0.9fr) auto auto;
    align-items: center;
    gap: 10px;
    margin-bottom: var(--space-lg);
    padding: 12px;
    border: 1px solid var(--color-rule);
    border-radius: var(--radius-lg);
    background: rgba(255, 255, 255, 0.78);
    box-shadow: var(--shadow-xs);
  }

  .launchgood-search,
  .launchgood-select {
    position: relative;
    display: flex;
    min-width: 0;
    height: 44px;
    align-items: center;
    border-radius: 11px;
    background: var(--color-paper);
  }

  .launchgood-search {
    gap: 9px;
    padding: 0 12px;
  }

  .launchgood-search > svg {
    width: 18px;
    height: 18px;
    flex: 0 0 auto;
    fill: none;
    stroke: var(--color-subtle);
    stroke-width: 1.7;
  }

  .launchgood-search input {
    width: 100%;
    min-width: 0;
    padding: 0;
    border: 0;
    outline: 0;
    background: transparent;
    color: var(--color-ink);
    font: inherit;
    font-size: var(--text-sm);
  }

  .launchgood-search input::placeholder { color: var(--color-subtle); }

  .launchgood-select select {
    width: 100%;
    height: 100%;
    appearance: none;
    padding: 0 34px 0 12px;
    border: 0;
    border-radius: inherit;
    background: transparent;
    color: var(--color-ink-2);
    font: inherit;
    font-size: var(--text-xs);
    cursor: pointer;
  }

  .launchgood-select > svg {
    position: absolute;
    right: 10px;
    width: 15px;
    height: 15px;
    fill: none;
    stroke: var(--color-muted);
    pointer-events: none;
  }

  .launchgood-zakat-filter {
    display: inline-flex;
    min-height: 44px;
    align-items: center;
    gap: 8px;
    color: var(--color-ink-2);
    font-size: var(--text-xs);
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }

  .launchgood-zakat-filter input {
    width: 17px;
    height: 17px;
    accent-color: var(--color-forest);
  }

  .launchgood-clear {
    min-height: 38px;
    padding: 0 8px;
    border: 0;
    background: transparent;
    color: var(--color-accent);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: 700;
    cursor: pointer;
  }

  .launchgood-sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .ramadan-section {
    scroll-margin-top: 96px;
    background:
      radial-gradient(70% 70% at 50% 0%, rgba(212, 232, 169, 0.22) 0%, transparent 70%),
      var(--color-paper);
    border-block: var(--rule-hair) solid var(--color-rule);
  }

  .launchgood-inline {
    display: inline-flex;
    align-items: center;
    margin-inline: 3px;
    vertical-align: middle;
  }

  .section-actions {
    display: flex;
    gap: var(--space-xs);
    flex-wrap: wrap;
  }

  .chip-row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: var(--space-lg);
  }

  .filter-chip {
    display: inline-flex;
    align-items: center;
    min-height: 38px;
    padding: 6px 16px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--color-rule-2);
    background: var(--color-surface);
    color: var(--color-ink-2);
    font-size: var(--text-xs);
    font-weight: 600;
    cursor: pointer;
    transition:
      background-color var(--dur-micro) var(--ease-out),
      border-color var(--dur-micro) var(--ease-out),
      color var(--dur-micro) var(--ease-out),
      transform var(--dur-micro) var(--ease-out);
  }

  .filter-chip:hover {
    border-color: var(--color-forest);
    color: var(--color-forest);
    transform: translateY(-1px);
  }

  .filter-chip.active {
    background: var(--color-forest);
    border-color: var(--color-forest);
    color: var(--color-lime);
  }

  /* =========================================================================
   * REDESIGNED EDITORIAL CAMPAIGN CARDS
   * ========================================================================= */
  .feed-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-lg);
  }

  .feed-card {
    display: flex;
    flex-direction: column;
    background: var(--color-surface);
    border: var(--rule-hair) solid var(--color-rule);
    border-radius: 22px;
    overflow: hidden;
    box-shadow: var(--shadow-sm);
    transition:
      transform var(--dur-short) var(--ease-out),
      box-shadow var(--dur-short) var(--ease-out),
      border-color var(--dur-short) var(--ease-out);
  }

  .feed-card:hover {
    transform: translateY(-5px);
    box-shadow: var(--shadow-md);
    border-color: var(--color-lime-line);
  }

  .card-image-link {
    position: relative;
    display: block;
    aspect-ratio: 16 / 10;
    overflow: hidden;
    background: var(--color-paper-2);
    text-decoration: none;
  }

  .card-image {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 520ms var(--ease-out);
  }

  .feed-card:hover .card-image {
    transform: scale(1.05);
  }

  .image-fallback {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-xs);
    background: linear-gradient(145deg, var(--color-forest) 0%, var(--color-forest-2) 100%);
    color: var(--color-forest-muted);
    font-size: var(--text-xs);
    font-weight: 600;
  }

  .image-fallback-lg {
    background: linear-gradient(145deg, #103c5a 0%, #165985 100%);
    color: #e9f4fb;
  }

  .fallback-mark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 46px;
    height: 46px;
    border-radius: 14px;
    background: rgba(255, 255, 255, 0.14);
    font-family: var(--font-display);
    font-weight: 800;
    font-size: var(--text-md);
    color: #ffffff;
  }

  .card-floating-badges {
    position: absolute;
    top: 12px;
    left: 12px;
    right: 12px;
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    z-index: 2;
  }

  .badge-glass {
    background: rgba(255, 255, 255, 0.9);
    border-color: rgba(255, 255, 255, 0.65);
    color: var(--color-forest);
    backdrop-filter: blur(8px);
  }

  .card-content {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 20px;
  }

  .card-org {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    font-size: var(--text-xs);
  }

  .org-link {
    font-weight: 700;
    color: var(--color-forest);
    text-decoration: none;
  }

  .org-link:hover {
    text-decoration: underline;
  }

  .org-name {
    font-weight: 700;
    color: var(--color-ink-2);
  }

  .org-sep {
    color: var(--color-rule-2);
  }

  .card-content h3 {
    font-size: 1.15rem;
    font-weight: 700;
    line-height: 1.25;
  }

  .card-content h3 a {
    color: var(--color-ink);
    text-decoration: none;
  }

  .card-content h3 a:hover {
    color: var(--color-accent);
  }

  .card-description {
    font-size: var(--text-sm);
    line-height: 1.5;
  }

  .card-bottom {
    margin-top: auto;
    padding-top: 12px;
    border-top: 1px solid var(--color-paper-2);
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .event-funding {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .funding-top-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }

  .funding-pct {
    display: inline-flex;
    padding: 2px 8px;
    border-radius: var(--radius-pill);
    background: var(--color-lime-soft);
    color: var(--color-forest);
    font-size: 11px;
    font-weight: 700;
  }

  .card-metric-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-xs);
    flex-wrap: wrap;
  }

  .card-amount {
    font-size: var(--text-sm);
    font-weight: 700;
    color: var(--color-forest);
  }

  .card-flow-hint {
    font-size: var(--text-xs);
  }

  .pending-funding {
    margin: 0;
    font-size: var(--text-xs);
    color: var(--color-amber);
    font-weight: 500;
  }

  .card-cta {
    width: 100%;
    min-height: 42px;
    justify-content: center;
  }

  .card-cta-outline {
    background: var(--color-paper);
    border-color: var(--color-rule-2);
    color: var(--color-forest);
  }

  .cta-arrow {
    transition: transform var(--dur-short) var(--ease-out);
  }

  .card-cta:hover .cta-arrow {
    transform: translateX(3px);
  }

  .feed-skeleton {
    min-height: 380px;
    border-radius: 22px;
    background: linear-gradient(90deg, var(--color-paper-2) 25%, var(--color-paper-3) 50%, var(--color-paper-2) 75%);
    background-size: 200% 100%;
    animation: shimmer 1.4s infinite linear;
  }

  @keyframes shimmer {
    from { background-position: 200% 0; }
    to { background-position: -200% 0; }
  }

  .source-footnote {
    margin-top: var(--space-lg);
    font-size: var(--text-xs);
    text-align: center;
  }

  .empty-state,
  .empty-masjids {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: var(--space-sm);
    padding: var(--space-2xl) var(--space-lg);
  }

  /* =========================================================================
   * SOFT MOSS TRUST SHOWCASE
   * ========================================================================= */
  .trust-section {
    border-bottom: none;
    padding-top: var(--space-lg);
    padding-bottom: var(--space-lg);
  }

  .trust-sanctuary {
    position: relative;
    background: linear-gradient(135deg, var(--color-lime-soft) 0%, #e7f0d8 56%, #f4f7ed 100%);
    color: var(--color-ink);
    border-radius: var(--radius-xl);
    padding: clamp(28px, 4.5vw, 56px);
    overflow: hidden;
    border: 1px solid var(--color-lime-line);
    box-shadow: var(--shadow-md);
  }

  .trust-sanctuary::before {
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
     background:
       radial-gradient(40% 80% at 92% 0%, rgba(212, 232, 169, 0.48) 0%, transparent 72%),
       repeating-linear-gradient(135deg, transparent 0 54px, rgba(8, 51, 41, 0.025) 55px 56px);
  }

  .trust-sanctuary-header {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-lg);
    flex-wrap: wrap;
    margin-bottom: var(--space-xl);
  }

  .trust-heading {
    display: flex;
    align-items: flex-start;
    gap: var(--space-md);
  }

  .trust-eyebrow {
    display: inline-block;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--color-lime);
    margin-bottom: 6px;
  }

  .trust-heading h2 {
    color: var(--color-forest);
  }

  .trust-lime-word {
    color: var(--color-forest);
    font-size: 1.08em;
    text-decoration: underline;
    text-decoration-color: var(--color-lime-line);
    text-decoration-thickness: 0.14em;
    text-underline-offset: 0.12em;
  }

  .trust-sub {
    margin-top: 8px;
    color: var(--color-muted);
    font-size: var(--text-sm);
  }

  .trust-grid {
    position: relative;
    z-index: 2;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-md);
  }

  .trust-card {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 24px;
    border-radius: var(--radius-lg);
    background: rgba(255, 255, 255, 0.82);
    border: 1px solid rgba(185, 206, 140, 0.68);
    box-shadow: var(--shadow-xs);
    transition: transform var(--dur-short) var(--ease-out), border-color var(--dur-short) var(--ease-out), box-shadow var(--dur-short) var(--ease-out);
  }

  .trust-card:hover {
    transform: translateY(-4px);
    border-color: var(--color-lime-line);
    box-shadow: var(--shadow-sm);
  }

  .trust-num {
    font-size: 2rem;
    line-height: 1;
    color: var(--color-accent);
  }

  .trust-card h3 {
    color: var(--color-forest);
    font-size: var(--text-title);
  }

  .trust-card p {
    font-size: var(--text-sm);
    color: var(--color-muted);
    line-height: 1.55;
  }

  .trust-card-note {
    margin-top: auto;
    padding-top: 10px;
    border-top: 1px solid var(--color-rule);
    font-size: var(--text-xs) !important;
    color: var(--color-subtle) !important;
  }

  /* =========================================================================
   * FIND A MASJID / SHORTAGES TABLE SECTION
   * ========================================================================= */
  .shortages-section {
    border-bottom: none;
  }

  .search-inline {
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    flex-wrap: wrap;
  }

  .search-input {
    width: 240px;
    border-radius: var(--radius-pill);
    padding-inline: 16px;
  }

  .nearby-status {
    margin: 0 0 var(--space-md);
    font-size: var(--text-sm);
    color: var(--color-forest);
    font-weight: 500;
  }

  .city-suggestions {
    margin: 0 0 var(--space-md);
    padding: 18px 20px;
    border: 1px solid var(--color-rule);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
  }

  .city-suggestions-heading,
  .directory-map-heading {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-md);
  }

  .city-suggestions-heading p,
  .directory-map-heading p {
    margin: 4px 0 0;
    font-size: var(--text-sm);
  }

  .city-suggestion-count,
  .map-count {
    flex: 0 0 auto;
    border-radius: var(--radius-pill);
    padding: 6px 10px;
    background: var(--color-lime-soft);
    color: var(--color-forest);
    font-size: var(--text-xs);
    font-weight: 700;
  }

  .city-suggestions .chip-row {
    margin-top: var(--space-sm);
  }

  .directory-map-card {
    margin: 0 0 var(--space-lg);
    padding: 20px;
    overflow: hidden;
    border: 1px solid var(--color-rule);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    box-shadow: 0 16px 38px rgba(7, 34, 27, 0.06);
  }

  .directory-map-heading {
    align-items: center;
    margin-bottom: var(--space-md);
  }

  .directory-map-heading h3 {
    margin: 5px 0 0;
    color: var(--color-forest);
    font-size: var(--text-title);
  }

  .map-note {
    margin: 10px 0 0;
    color: var(--color-muted);
    font-size: var(--text-xs);
    line-height: 1.5;
  }

  .notice-spaced {
    margin-bottom: var(--space-md);
  }

  .masjid-name-link {
    font-weight: 700;
    color: var(--color-forest);
    text-decoration: none;
  }

  .masjid-name-link:hover {
    text-decoration: underline;
  }

  .masjid-city-meta {
    font-size: var(--text-xs);
    margin-top: 2px;
  }

  .col-right {
    text-align: right;
  }

  .tonight-amount {
    font-weight: 700;
    color: var(--color-forest);
  }

  .tonight-pct {
    font-size: var(--text-xs);
  }

  /* =========================================================================
   * RESPONSIVE BREAKPOINTS
   * ========================================================================= */
  @media (max-width: 1080px) {
    .bento-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .feed-grid,
    .trust-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .launchgood-filters {
      grid-template-columns: minmax(0, 1fr) minmax(140px, 0.7fr);
    }
    .launchgood-search { grid-column: 1 / -1; }
    .float-pill-lime { left: 0; top: 10px; }
    .float-pill-white { right: 0; top: 10px; }
  }

  @media (max-width: 760px) {
    .launchgood-section-title {
      align-items: flex-start;
      flex-direction: column;
      gap: 6px;
    }
    .launchgood-section-top {
      align-items: flex-start;
      flex-direction: column;
      gap: 8px;
    }
    .launchgood-filters {
      grid-template-columns: minmax(0, 1fr);
      gap: 8px;
      padding: 10px;
    }
    .launchgood-search { grid-column: auto; }
    .launchgood-clear { justify-self: start; }
    .hero-arcade {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }
    .arch-outer {
      display: none;
    }
    .arch-mid { height: 210px; }
    .arch-center { height: 260px; }
    .float-pill {
      position: static;
      animation: none;
      margin-bottom: 10px;
    }
    .hero-arcade-wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      padding-top: 0;
    }
    .float-pill-lime,
    .float-pill-white {
      width: 100%;
      max-width: 340px;
      justify-content: flex-start;
    }
    .hero-arcade {
      margin-top: 12px;
    }
    .bento-grid,
    .feed-grid,
    .trust-grid {
      grid-template-columns: minmax(0, 1fr);
    }
    .search-inline {
      width: 100%;
    }
    .search-input {
      width: 100%;
      flex: 1;
      min-width: 160px;
    }
    .city-suggestions,
    .directory-map-card {
      padding: 16px;
    }
    .directory-map-heading {
      align-items: flex-start;
    }
    .directory-map-card :global(.map-frame) {
      height: 300px !important;
    }
    .trust-sanctuary {
      border-radius: var(--radius-lg);
      padding: 24px 18px;
    }
  }

  @media (max-width: 360px) {
    .hero-copy-center h1 {
      font-size: 2.15rem;
    }
  }

  @media (min-width: 900px) {
    .hero-copy-center {
      max-width: 1000px;
    }

    .hero-copy-center h1 {
      max-width: none;
      font-size: clamp(2.4rem, 3.2vw, 3.2rem);
    }

    .hero-heading-line {
      display: block;
    }
  }
</style>
