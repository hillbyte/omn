<script lang="ts">
  import { page } from '$app/stores'
  import { onMount } from 'svelte'
  import { apiFetch, formatMoney } from '$lib/api'
  import Mascot from '$lib/components/Mascot.svelte'
  import PublicReportForm from '$lib/components/PublicReportForm.svelte'
  import PublicShareAction from '$lib/components/PublicShareAction.svelte'
  import NightStrip from '$lib/components/NightStrip.svelte'
  import OsmMap from '$lib/components/OsmMap.svelte'
  import ClaimSheet, { type ClaimDay, type VerifiedPayment } from '$lib/components/ClaimSheet.svelte'
  import { defaultPhoneCountryCode, normalizePhoneNumber } from '$lib/phone'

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
      imageUrl: string | null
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
      imageUrl: string | null
      funding: {
        goalMinor: number
        currency: string
        confirmedMinor: number
        pendingMinor: number
        fundedPercentage: number
      } | null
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
  let reportSuccess = $state('')
  let followLoading = $state(false)
  let followSignedIn = $state(false)
  let isFollowing = $state(false)
  let followAlertEvents = $state(false)
  let followAlertNeeds = $state(false)
  let followBusy = $state(false)
  let followActionError = $state('')
  let followStatusMessage = $state('')

  const slug = $derived($page.params.slug ?? '')

  function contactLinks(masjid: MasjidDetail['masjid']) {
    const countryCode = defaultPhoneCountryCode(masjid.country)
    const phone = masjid.phone ? normalizePhoneNumber(masjid.phone, countryCode) : null
    const whatsapp = masjid.whatsapp ? normalizePhoneNumber(masjid.whatsapp, countryCode) : null
    const destination = `${masjid.lat},${masjid.lng}`

    return {
      phone,
      whatsapp,
      directions: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`,
      email: masjid.email,
    }
  }

  const contacts = $derived(
    data
      ? contactLinks(data.masjid)
      : { phone: null, whatsapp: null, directions: '', email: null },
  )

  async function loadFollowStatus(masjidId: string) {
    followLoading = true
    followActionError = ''
    try {
      const session = await apiFetch<{ user: unknown | null }>('/v1/auth/me?audience=web')
      followSignedIn = Boolean(session.data.user)
      if (!session.data.user) {
        isFollowing = false
        followAlertEvents = false
        followAlertNeeds = false
        return
      }

      const response = await apiFetch<{ follows: Array<{ masjidId: string; alertEvents: boolean; alertNeeds: boolean }> }>('/v1/me/follows')
      const follow = response.data.follows.find((item) => item.masjidId === masjidId)
      isFollowing = Boolean(follow)
      followAlertEvents = follow?.alertEvents ?? false
      followAlertNeeds = follow?.alertNeeds ?? false
    } catch (err) {
      followActionError = err instanceof Error ? err.message : 'Follow status could not be loaded.'
    } finally {
      followLoading = false
    }
  }

  async function followMasjid(masjidId: string) {
    if (followBusy) return
    followBusy = true
    followActionError = ''
    followStatusMessage = ''
    try {
      await apiFetch('/v1/me/follows', {
        method: 'POST',
        body: JSON.stringify({ masjidId }),
      })
      isFollowing = true
      followAlertEvents = false
      followAlertNeeds = false
      followStatusMessage = 'You are following this masjid. Email alerts are off until you choose them.'
    } catch (err) {
      followActionError = err instanceof Error ? err.message : 'This masjid could not be followed.'
    } finally {
      followBusy = false
    }
  }

  async function saveFollowAlerts(key: 'alertEvents' | 'alertNeeds', enabled: boolean) {
    if (!data || !isFollowing || followBusy) return
    followBusy = true
    followActionError = ''
    followStatusMessage = ''
    const previousEvents = followAlertEvents
    const previousNeeds = followAlertNeeds
    if (key === 'alertEvents') followAlertEvents = enabled
    else followAlertNeeds = enabled
    try {
      await apiFetch(`/v1/me/follows/${data.masjid.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          alertEvents: followAlertEvents,
          alertNeeds: followAlertNeeds,
        }),
      })
      followStatusMessage = 'Your email alert choices are saved.'
    } catch (err) {
      followAlertEvents = previousEvents
      followAlertNeeds = previousNeeds
      followActionError = err instanceof Error ? err.message : 'Alert choices could not be saved.'
    } finally {
      followBusy = false
    }
  }

  async function unfollowMasjid(masjidId: string) {
    if (followBusy) return
    followBusy = true
    followActionError = ''
    followStatusMessage = ''
    try {
      await apiFetch(`/v1/me/follows/${masjidId}`, { method: 'DELETE' })
      isFollowing = false
      followAlertEvents = false
      followAlertNeeds = false
      followStatusMessage = 'You have unfollowed this masjid. Its email alerts have stopped.'
    } catch (err) {
      followActionError = err instanceof Error ? err.message : 'This masjid could not be unfollowed.'
    } finally {
      followBusy = false
    }
  }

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
      void loadFollowStatus(detailRes.data.masjid.id)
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

  function onReportSubmitted() {
    reportSuccess = 'Thank you. OMN staff will review your report.'
    showReport = false
  }

  onMount(load)
</script>

<div class="container" style="padding-top: 24px;">
  <a href="/" class="muted" style="font-size: 13px;">All masjids</a>

  {#if loading}
    <p class="muted" style="margin-top: 24px;">Loading…</p>
  {:else if error || !data}
    <div class="notice" style="margin-top: 24px;">
      <strong>[!]</strong>
      <span>{error || 'Masjid not found.'}</span>
    </div>
  {:else}
    {@const m = data.masjid}
    {@const strip = data.nightStrip}

    <section class="section" style="padding-top: 16px;">
      <div class="profile-cover">
        {#if m.imageUrl}
          <img src={m.imageUrl} alt="{m.name} masjid profile" />
        {:else}
          <Mascot variant="badge" size={52} />
          <span>Masjid profile</span>
        {/if}
      </div>
      <div class="profile-head">
        <div>
          <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
            <h1>{m.name}</h1>
            {#if m.verified}
              <span class="badge badge-verified verified-badge"><Mascot variant="badge" size={16} /> Verified</span>
            {:else}
              <span class="badge">Pending review</span>
            {/if}
          </div>
          <p class="muted" style="margin-top: 6px; font-size: 14px;">{m.address}</p>
        </div>

        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <PublicShareAction
            href={`/masjid/${m.slug}`}
            title={m.name}
            text={`Find ${m.name} on Open Masjid Network.`}
          />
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
          <button
            type="button"
            class="btn"
            aria-expanded={showReport}
            aria-controls={`masjid-report-${m.id}`}
            onclick={() => {
              showReport = !showReport
              reportSuccess = ''
            }}
          >
            {showReport ? 'Close report form' : 'Report a problem'}
          </button>
        </div>
      </div>

      <aside class="follow-panel" aria-label="Follow this masjid" data-testid="masjid-follow-panel">
        <div class="follow-copy">
          <p class="eyebrow">Stay connected</p>
          <h2>Keep up with {m.name}</h2>
          <p class="muted">Follow this masjid, then choose whether you want email about new public events or community needs.</p>
        </div>
        {#if followLoading}
          <p class="muted" aria-live="polite">Checking your follow status…</p>
        {:else if !followSignedIn}
          <a href="/account?next=/masjid/{m.slug}" class="btn btn-sm btn-primary" data-testid="masjid-follow-sign-in">Sign in to follow</a>
        {:else if isFollowing}
          <div class="follow-controls">
            <label class="follow-option">
              <input type="checkbox" checked={followAlertEvents} disabled={followBusy} onchange={(event) => void saveFollowAlerts('alertEvents', (event.currentTarget as HTMLInputElement).checked)} data-testid="masjid-follow-events-alert" />
              <span>Public events</span>
            </label>
            <label class="follow-option">
              <input type="checkbox" checked={followAlertNeeds} disabled={followBusy} onchange={(event) => void saveFollowAlerts('alertNeeds', (event.currentTarget as HTMLInputElement).checked)} data-testid="masjid-follow-needs-alert" />
              <span>Community needs</span>
            </label>
            <div class="follow-action-row">
              <a href="/following">Manage all follows</a>
              <button type="button" class="btn btn-sm" onclick={() => void unfollowMasjid(m.id)} disabled={followBusy} data-testid="masjid-unfollow">
                {followBusy ? 'Saving…' : 'Unfollow'}
              </button>
            </div>
          </div>
        {:else}
          <div class="follow-invite">
            <p class="muted">Following keeps this profile in your list. Email alerts stay off until you enable them.</p>
            <button type="button" class="btn btn-sm btn-primary" onclick={() => void followMasjid(m.id)} disabled={followBusy} data-testid="masjid-follow">
              {followBusy ? 'Following…' : 'Follow masjid'}
            </button>
          </div>
        {/if}
        {#if followActionError}
          <p class="follow-message follow-error" role="alert" data-testid="masjid-follow-error">{followActionError}</p>
        {/if}
        {#if followStatusMessage}
          <p class="follow-message follow-success" role="status" data-testid="masjid-follow-success">{followStatusMessage}</p>
        {/if}
      </aside>

      {#if m.verified}
        <aside class="profile-trust-note">
          <Mascot variant="badge" size={28} />
          <div>
            <strong>OMN-verified profile</strong>
            <p class="muted">Staff reviewed the submitted masjid details and payment information. Verification does not guarantee fundraising outcomes.</p>
          </div>
        </aside>
      {/if}

      {#if reportSuccess}
        <div class="notice notice-pine" role="status" style="margin-top: 14px;"><span>{reportSuccess}</span></div>
      {/if}

      {#if showReport}
        <PublicReportForm
          formId={`masjid-report-${m.id}`}
          targetType="masjid"
          targetId={m.id}
          targetName={m.name}
          onCancel={() => (showReport = false)}
          onSubmitted={onReportSubmitted}
        />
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
          <div class="table-card">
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
              <div class="contact-details">
                <div>
                  <span class="muted">Phone:</span>
                  {#if contacts.phone}<a class="contact-value num" href="tel:{contacts.phone}">{contacts.phone}</a>{:else}<span class="contact-value">{m.phone || '—'}</span>{/if}
                </div>
                <div>
                  <span class="muted">WhatsApp:</span>
                  {#if contacts.whatsapp}<a class="contact-value num" href="https://wa.me/{contacts.whatsapp.slice(1)}">{contacts.whatsapp}</a>{:else}<span class="contact-value">{m.whatsapp || '—'}</span>{/if}
                </div>
                <div>
                  <span class="muted">Email:</span>
                  {#if m.email}<a class="contact-value" href="mailto:{encodeURIComponent(m.email)}">{m.email}</a>{:else}<span class="contact-value">—</span>{/if}
                </div>
              </div>
            {:else}
              <p class="muted" style="font-size: 14px;">
                Contact details appear once staff complete verification.
              </p>
            {/if}
            <div class="contact-actions">
              {#if m.verified && contacts.phone}
                <a class="btn btn-sm" href="tel:{contacts.phone}">Call masjid</a>
              {/if}
              {#if m.verified && contacts.whatsapp}
                <a
                  class="btn btn-sm"
                  href="https://wa.me/{contacts.whatsapp.slice(1)}"
                  target="_blank"
                  rel="noopener noreferrer"
                >WhatsApp</a>
              {/if}
              <a class="btn btn-sm" href={contacts.directions} target="_blank" rel="noopener noreferrer">
                Get directions
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <h2 style="margin-bottom: 12px;">Masjid needs &amp; events</h2>
      {#if data.events.length === 0}
        <div class="profile-empty"><Mascot variant="badge" size={36} /><p class="muted">No current needs or events are posted. Check back to see how you can support this community.</p></div>
      {:else}
        <div class="profile-feed">
          {#each data.events as ev (ev.id)}
            <article class="profile-post" data-testid="masjid-post-{ev.id}">
              <a href="/events/{ev.id}" class="profile-post-image" aria-label="View {ev.title}">
                {#if ev.imageUrl}<img src={ev.imageUrl} alt="" loading="lazy" />{:else}<div class="image-fallback"><Mascot variant="badge" size={42} /><span>Community post</span></div>{/if}
              </a>
              <div class="profile-post-copy">
                <div class="profile-post-meta"><span class="badge">{ev.type.replaceAll('_', ' ')}</span><span class="num target">{ev.goalMinor > 0 ? formatMoney(ev.goalMinor, ev.currency) : 'Open target'}</span></div>
                <h3><a href="/events/{ev.id}">{ev.title}</a></h3>
                {#if ev.description}<p class="muted">{ev.description}</p>{/if}
                {#if ev.funding && ev.funding.goalMinor > 0}
                  <div class="profile-funding">
                    <div
                      class="progress-track"
                      role="progressbar"
                      aria-label="{ev.funding.fundedPercentage}% of target confirmed"
                      aria-valuenow={ev.funding.fundedPercentage}
                      aria-valuemin="0"
                      aria-valuemax="100"
                    >
                      <div class="progress-fill" style="width: {Math.min(100, Math.max(0, ev.funding.fundedPercentage))}%;"></div>
                    </div>
                    <div class="profile-funding-metrics">
                      <strong class="num">{formatMoney(ev.funding.confirmedMinor, ev.funding.currency)} raised</strong>
                      <span class="muted num">of {formatMoney(ev.funding.goalMinor, ev.funding.currency)}</span>
                    </div>
                    {#if ev.funding.pendingMinor > 0}
                      <span class="muted profile-pending">{formatMoney(ev.funding.pendingMinor, ev.funding.currency)} awaiting masjid confirmation</span>
                    {/if}
                  </div>
                {/if}
                <a class="btn btn-sm" href="/events/{ev.id}">View event and support</a>
              </div>
            </article>
          {/each}
        </div>
      {/if}
    </section>

    <section class="section" style="border-bottom: none;">
      <h2 style="margin-bottom: 12px;">Transparency ledger</h2>
      {#if ledger.length === 0}
        <div class="profile-empty"><Mascot variant="badge" size={32} /><p class="muted">No claims recorded yet.</p></div>
      {:else}
        <div class="table-card">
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
        </div>
      {/if}
    </section>

    {#if activeClaimDay && strip}
      <ClaimSheet
        day={activeClaimDay}
        masjidName={m.name}
        currency={strip.currency}
        paymentMethods={data.paymentMethods}
        paymentsPaused={data.paymentsPausedForReview}
          hasApprovedPaymentMethods={data.paymentMethods.length > 0}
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
    gap: var(--space-lg);
    flex-wrap: wrap;
  }

  .profile-cover {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 150px;
    max-height: 280px;
    margin-bottom: var(--space-lg);
    overflow: hidden;
    border: var(--rule-hair) solid var(--color-rule);
    border-radius: var(--radius-lg);
    background: var(--color-accent-soft);
    color: var(--color-accent);
  }

  .profile-cover img {
    display: block;
    width: 100%;
    height: 100%;
    min-height: 150px;
    max-height: 280px;
    object-fit: cover;
  }

  .profile-cover span {
    margin-left: var(--space-sm);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .profile-head h1 {
    max-width: none;
    font-size: var(--text-display-s);
  }

  .verified-badge {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2xs);
  }

  .profile-trust-note {
    display: flex;
    align-items: flex-start;
    gap: var(--space-sm);
    max-width: 720px;
    margin-top: var(--space-md);
    padding: var(--space-sm) var(--space-md);
    border: var(--rule-hair) solid var(--color-accent-line);
    border-radius: var(--radius-md);
    background: var(--color-accent-soft);
    font-size: var(--text-sm);
  }

  .profile-trust-note p {
    margin-top: var(--space-2xs);
  }

  .follow-panel { display:grid; grid-template-columns:minmax(0, 1fr) auto; align-items:center; gap:var(--space-lg); margin-top:var(--space-lg); padding:var(--space-md) var(--space-lg); border:var(--rule-hair) solid var(--color-lime-line); border-radius:var(--radius-md); background:linear-gradient(110deg, var(--color-lime-soft), var(--color-surface) 68%); }
  .follow-copy { max-width:560px; }
  .follow-copy .eyebrow { color:var(--color-accent); font-size:var(--text-2xs); font-weight:750; letter-spacing:.1em; text-transform:uppercase; }
  .follow-copy h2 { margin-top:3px; color:var(--color-forest); font-size:var(--text-title); }
  .follow-copy > p:last-child { margin-top:5px; font-size:var(--text-xs); line-height:1.5; }
  .follow-controls { display:grid; grid-template-columns:repeat(2, max-content); gap:var(--space-xs) var(--space-md); justify-content:end; }
  .follow-option { display:inline-flex; align-items:center; gap:7px; min-height:38px; color:var(--color-ink-2); font-size:var(--text-xs); cursor:pointer; }
  .follow-option input { width:17px; height:17px; accent-color:var(--color-forest); }
  .follow-action-row { display:flex; align-items:center; justify-content:flex-end; gap:var(--space-sm); grid-column:1 / -1; padding-top:var(--space-2xs); }
  .follow-action-row a { color:var(--color-accent); font-size:var(--text-xs); font-weight:700; text-underline-offset:3px; }
  .follow-invite { display:grid; justify-items:start; gap:var(--space-xs); max-width:290px; }
  .follow-invite p { font-size:var(--text-xs); line-height:1.5; }
  .follow-message { grid-column:1 / -1; margin:0; font-size:var(--text-xs); }
  .follow-error { color:var(--color-amber); }
  .follow-success { color:var(--color-accent); }

  .section-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-md);
    margin-bottom: var(--space-md);
    flex-wrap: wrap;
  }

  .two-col {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--space-lg);
  }
  .profile-feed { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-md); }
  .profile-post { display: grid; grid-template-columns: minmax(140px, .8fr) minmax(0, 1fr); border: var(--rule-hair) solid var(--color-rule); border-radius: var(--radius-lg); overflow: hidden; background: var(--color-surface); box-shadow: var(--shadow-sm); min-width: 0; }
  .profile-post-image { display: block; min-height: 170px; color: var(--color-accent); }
  .profile-post-image img, .profile-post-image .image-fallback { display: flex; width: 100%; height: 100%; min-height: 170px; object-fit: cover; }
  .image-fallback { align-items: center; justify-content: center; flex-direction: column; gap: var(--space-xs); background: var(--color-accent-soft); font-size: var(--text-xs); }
  .profile-empty { display: flex; align-items: center; gap: var(--space-sm); padding: var(--space-md); border: var(--rule-hair) solid var(--color-rule); border-radius: var(--radius-md); background: var(--color-surface); }
  .profile-post-copy { padding: var(--space-md); display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-sm); }
  .profile-post-copy h3 { font-size: var(--text-title); }
  .profile-post-copy h3 a { color: var(--color-ink); text-decoration: none; }
  .profile-post-copy p { font-size: var(--text-xs); }
  .profile-post-meta { display: flex; gap: var(--space-xs); align-items: center; justify-content: space-between; width: 100%; }
  .target { color: var(--color-accent); font-size: var(--text-xs); font-weight: 600; }
  .profile-funding { display: flex; flex-direction: column; gap: var(--space-xs); width: 100%; margin-top: auto; padding-top: var(--space-xs); }
  .profile-funding-metrics { display: flex; justify-content: space-between; gap: var(--space-xs); width: 100%; font-size: var(--text-2xs); flex-wrap: wrap; }
  .profile-pending { font-size: var(--text-2xs); }
  .profile-empty { border: var(--rule-hair) solid var(--color-rule); border-radius: var(--radius-md); background: var(--color-surface); padding: var(--space-lg); }
  .table-card { max-width:100%; min-width:0; overflow-x:auto; border:var(--rule-hair) solid var(--color-rule); border-radius:var(--radius-md); background:var(--color-surface); }
  .contact-details { display: flex; flex-direction: column; gap: 8px; font-size: 14px; }
  .contact-details > div { display: flex; flex-wrap: wrap; gap: 4px 8px; min-width: 0; }
  .contact-value { min-width: 0; overflow-wrap: anywhere; }
  .contact-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }

  @media (max-width: 820px) {
    .two-col {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (max-width: 680px) { .profile-feed { grid-template-columns: minmax(0, 1fr); } }
  @media (max-width: 440px) { .profile-post { grid-template-columns: minmax(0, 1fr); } .profile-post-image, .profile-post-image img, .profile-post-image .image-fallback { min-height: 180px; } }
  @media (max-width: 640px) { .follow-panel { grid-template-columns:minmax(0, 1fr); padding:var(--space-md); } .follow-controls { grid-template-columns:minmax(0, 1fr); justify-content:start; } .follow-action-row { grid-column:auto; justify-content:space-between; } .follow-invite { max-width:none; } }
</style>
