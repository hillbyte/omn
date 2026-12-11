<script lang="ts">
  import { page } from '$app/stores'
  import { onMount } from 'svelte'
  import { apiFetch, formatMoney } from '$lib/api'
  import NightStrip from '$lib/components/NightStrip.svelte'
  import OsmMap from '$lib/components/OsmMap.svelte'
  import ClaimSheet, { type ClaimDay, type VerifiedPayment } from '$lib/components/ClaimSheet.svelte'

  interface MasjidDetail {
    masjid: {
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
      phone: string | null
      whatsapp: string | null
      email: string | null
      description: string | null
      prayerTimes: {
        fajr: { adhan: string; jamaat: string }
        dhuhr: { adhan: string; jamaat: string }
        asr: { adhan: string; jamaat: string }
        maghrib: { adhan: string; jamaat: string }
        isha: { adhan: string; jamaat: string }
        jummah: { khutbah: string; jamaat: string }
        method?: string
      }
    }
    nightStrip: {
      programId: string
      eventId: string
      title: string
      currency: string
      monthTargetMinor: number
      totalConfirmedMinor: number
      totalFundedMinor: number
      totalShortageMinor: number
      tonight: ClaimDay | null
      days: ClaimDay[]
    } | null
    events: Array<{
      id: string
      type: string
      title: string
      description: string | null
      status: string
      goalMinor: number
      currency: string
    }>
    paymentMethods: VerifiedPayment[]
    paymentsPausedForReview: boolean
  }

  interface LedgerRow {
    id: string
    donorName: string
    kind: string
    quantity: number
    amountMinor: number
    currency: string
    status: string
    dayNumber: number
    date: string
  }

  let data = $state<MasjidDetail | null>(null)
  let ledger = $state<LedgerRow[]>([])
  let loading = $state(true)
  let error = $state('')
  let activeClaimDay = $state<ClaimDay | null>(null)

  let showReport = $state(false)
  let reporterName = $state('')
  let reportReason = $state('')
  let reportDetails = $state('')
  let reportSuccess = $state('')

  const slug = $derived($page.params.slug ?? '')

  async function load() {
    if (!slug) return
    loading = true
    error = ''
    try {
      const [detailRes, ledgerRes] = await Promise.all([
        apiFetch<MasjidDetail>(`/v1/masjids/${slug}`),
        apiFetch<{ ledger: LedgerRow[] }>(`/v1/masjids/${slug}/transparency`),
      ])
      data = detailRes.data
      ledger = ledgerRes.data.ledger
      if (activeClaimDay && data.nightStrip) {
        activeClaimDay =
          data.nightStrip.days.find((d) => d.id === activeClaimDay?.id) ?? activeClaimDay
      }
    } catch (err) {
      error = err instanceof Error ? err.message : 'Failed to load masjid profile.'
    } finally {
      loading = false
    }
  }

  async function submitReport(e: SubmitEvent) {
    e.preventDefault()
    if (!data) return
    await apiFetch('/v1/reports', {
      method: 'POST',
      body: JSON.stringify({
        targetType: 'masjid',
        targetId: data.masjid.id,
        reporterName,
        reason: reportReason,
        details: reportDetails,
      }),
    })
    reportSuccess = 'Report sent to OMN staff.'
    reporterName = ''
    reportReason = ''
    reportDetails = ''
    showReport = false
  }

  onMount(load)
</script>

<div class="container" style="padding-top: 24px;">
  <a href="/" class="muted" style="font-size: 13px;">&larr; All masjids</a>

  {#if loading}
    <p class="muted" style="margin-top: 24px;">Loading...</p>
  {:else if error || !data}
    <div class="notice" style="margin-top: 24px;">
      <strong>[!]</strong>
      <span>{error || 'Masjid not found.'}</span>
    </div>
  {:else}
    {@const m = data.masjid}
    {@const strip = data.nightStrip}

    <section class="section" style="padding-top: 16px;">
      <div class="profile-head">
        <div>
          <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
            <h1>{m.name}</h1>
            {#if m.verified}
              <span class="badge badge-verified">Verified</span>
            {:else}
              <span class="badge">Pending review</span>
            {/if}
          </div>
          <p class="muted" style="margin-top: 6px; font-size: 14px;">{m.address}</p>
        </div>

        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          {#if strip?.tonight}
            <button
              type="button"
              class="btn btn-primary"
              onclick={() => (activeClaimDay = strip.tonight)}
            >
              Cover tonight
            </button>
          {/if}
          {#if strip?.eventId}
            <a href="/events/{strip.eventId}" class="btn">QR poster</a>
          {/if}
          <button type="button" class="btn" onclick={() => (showReport = !showReport)}>
            Report
          </button>
        </div>
      </div>

      {#if reportSuccess}
        <div class="notice notice-pine" style="margin-top: 14px;"><span>{reportSuccess}</span></div>
      {/if}

      {#if showReport}
        <form onsubmit={submitReport} class="panel" style="margin-top: 14px; max-width: 520px;">
          <h3 style="margin-bottom: 10px;">Report an issue</h3>
          <div style="display: flex; flex-direction: column; gap: 10px;">
            <input class="input" bind:value={reporterName} placeholder="Your name" required />
            <input class="input" bind:value={reportReason} placeholder="Reason" required />
            <textarea class="textarea" bind:value={reportDetails} placeholder="Details"></textarea>
            <div style="display: flex; gap: 8px;">
              <button type="submit" class="btn btn-primary btn-sm">Submit</button>
              <button type="button" class="btn btn-sm" onclick={() => (showReport = false)}>Cancel</button>
            </div>
          </div>
        </form>
      {/if}
    </section>

    {#if strip}
      <section class="section">
        <div class="section-head">
          <div>
            <h2>{strip.title}</h2>
            <p class="muted" style="font-size: 14px; margin-top: 4px;">
              Select any night on the calendar to cover remaining money, meals, water, or volunteers.
            </p>
          </div>
          <div class="num" style="text-align: right; font-size: 14px;">
            <div><strong>{formatMoney(strip.totalConfirmedMinor, strip.currency)}</strong> confirmed</div>
            <div class="muted">
              {formatMoney(strip.totalShortageMinor, strip.currency)} left of
              {formatMoney(strip.monthTargetMinor, strip.currency)}
            </div>
          </div>
        </div>

        {#if data.paymentsPausedForReview}
          <div class="notice" style="margin-bottom: 16px;">
            <strong>[!]</strong>
            <span>Payment details are under admin re-verification.</span>
          </div>
        {/if}

        <!-- BIG INTERACTIVE CALENDAR VIEW -->
        <NightStrip
          view="calendar"
          days={strip.days}
          currency={strip.currency}
          selectedDayNumber={activeClaimDay?.dayNumber ?? null}
          onSelect={(d) => {
            const full = strip.days.find((fd) => fd.dayNumber === d.dayNumber)
            if (full) activeClaimDay = full
          }}
        />
      </section>
    {/if}

    <section class="section">
      <div class="two-col">
        <div>
          <h2 style="margin-bottom: 12px;">Prayer times</h2>
          <table class="omn-table">
            <thead>
              <tr>
                <th>Prayer</th>
                <th>Adhan</th>
                <th>Jamaat</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>Fajr</td><td class="num">{m.prayerTimes.fajr.adhan}</td><td class="num"><strong>{m.prayerTimes.fajr.jamaat}</strong></td></tr>
              <tr><td>Dhuhr</td><td class="num">{m.prayerTimes.dhuhr.adhan}</td><td class="num"><strong>{m.prayerTimes.dhuhr.jamaat}</strong></td></tr>
              <tr><td>Asr</td><td class="num">{m.prayerTimes.asr.adhan}</td><td class="num"><strong>{m.prayerTimes.asr.jamaat}</strong></td></tr>
              <tr><td>Maghrib</td><td class="num">{m.prayerTimes.maghrib.adhan}</td><td class="num"><strong>{m.prayerTimes.maghrib.jamaat}</strong></td></tr>
              <tr><td>Isha</td><td class="num">{m.prayerTimes.isha.adhan}</td><td class="num"><strong>{m.prayerTimes.isha.jamaat}</strong></td></tr>
              <tr><td>Jummah</td><td class="num">{m.prayerTimes.jummah.khutbah}</td><td class="num"><strong>{m.prayerTimes.jummah.jamaat}</strong></td></tr>
            </tbody>
          </table>
        </div>

        <div>
          <h2 style="margin-bottom: 12px;">Location &amp; contact</h2>
          <OsmMap
            pins={[{ id: m.id, name: m.name, lat: m.lat, lng: m.lng, verified: m.verified }]}
            center={[m.lat, m.lng]}
            zoom={15}
            height="240px"
          />

          <div class="panel" style="margin-top: 12px;">
            {#if m.verified}
              <div style="display: flex; flex-direction: column; gap: 6px; font-size: 14px;">
                <div><span class="muted">Phone:</span> <strong class="num">{m.phone || '—'}</strong></div>
                <div><span class="muted">WhatsApp:</span> <strong class="num">{m.whatsapp || '—'}</strong></div>
                <div><span class="muted">Email:</span> <span>{m.email || '—'}</span></div>
              </div>
            {:else}
              <p class="muted" style="font-size: 14px;">
                Contact numbers appear once staff complete verification.
              </p>
            {/if}
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <h2 style="margin-bottom: 12px;">Masjid needs &amp; events</h2>
      {#if data.events.length === 0}
        <p class="muted">No active posts.</p>
      {:else}
        <table class="omn-table">
          <thead>
            <tr>
              <th>Title</th>
              <th>Type</th>
              <th style="text-align: right;">Target</th>
              <th style="text-align: right;"></th>
            </tr>
          </thead>
          <tbody>
            {#each data.events as ev (ev.id)}
              <tr>
                <td>
                  <a href="/events/{ev.id}" style="font-weight: 500;">{ev.title}</a>
                  {#if ev.description}
                    <div class="muted" style="font-size: 13px; margin-top: 2px;">{ev.description}</div>
                  {/if}
                </td>
                <td><span class="badge">{ev.type.replace('_', ' ')}</span></td>
                <td class="num" style="text-align: right;">
                  {ev.goalMinor > 0 ? formatMoney(ev.goalMinor, ev.currency) : 'Open'}
                </td>
                <td style="text-align: right;">
                  <a href="/events/{ev.id}" class="btn btn-sm">Open &amp; QR</a>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
    </section>

    <section class="section" style="border-bottom: none;">
      <h2 style="margin-bottom: 12px;">Transparency ledger</h2>
      {#if ledger.length === 0}
        <p class="muted">No claims recorded yet.</p>
      {:else}
        <table class="omn-table">
          <thead>
            <tr>
              <th>Night</th>
              <th>Contributor</th>
              <th>Contribution</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {#each ledger as row (row.id)}
              <tr>
                <td class="num">Night {row.dayNumber}</td>
                <td>{row.donorName}</td>
                <td class="num">
                  {row.kind === 'money'
                    ? formatMoney(row.amountMinor, row.currency)
                    : `${row.quantity} ${row.kind}`}
                </td>
                <td>
                  <span class="badge" class:badge-verified={row.status === 'confirmed'}>
                    {row.status === 'confirmed' ? 'Confirmed' : `${row.status} (funded)`}
                  </span>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
    </section>

    {#if activeClaimDay && strip}
      <ClaimSheet
        day={activeClaimDay}
        masjidName={m.name}
        currency={strip.currency}
        paymentMethods={data.paymentMethods}
        paymentsPaused={data.paymentsPausedForReview}
        onClose={() => (activeClaimDay = null)}
        onClaimUpdated={load}
      />
    {/if}
  {/if}
</div>

<style>
  .profile-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 20px;
    flex-wrap: wrap;
  }

  .section-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 18px;
    flex-wrap: wrap;
  }

  .two-col {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 32px;
  }

  @media (max-width: 820px) {
    .two-col {
      grid-template-columns: 1fr;
    }
  }
</style>
