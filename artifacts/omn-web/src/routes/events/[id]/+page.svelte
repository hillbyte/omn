<script lang="ts">
  import { page } from '$app/stores'
  import { onMount } from 'svelte'
  import QRCode from 'qrcode'
  import { apiFetch, formatMoney } from '$lib/api'
  import Mascot from '$lib/components/Mascot.svelte'
  import PublicReportForm from '$lib/components/PublicReportForm.svelte'
  import PublicShareAction from '$lib/components/PublicShareAction.svelte'
  import NightStrip from '$lib/components/NightStrip.svelte'
  import ClaimSheet, { type ClaimDay, type VerifiedPayment } from '$lib/components/ClaimSheet.svelte'
  import EventContributionSheet from '$lib/components/EventContributionSheet.svelte'
  import CountryLocation from '$lib/components/CountryLocation.svelte'
  import { paymentMethodTypeLabel } from '$lib/payment-methods'

  interface EventDetail {
    event: {
      id: string
      type: string
      title: string
      description: string | null
      goalMinor: number
      currency: string
      imageUrl: string | null
    }
    funding: {
      goalMinor: number
      currency: string
      confirmedMinor: number
      pendingMinor: number
      fundedPercentage: number
    } | null
    masjid: {
      id: string
      name: string
      slug: string
      city: string
      country: string | null
      address: string
      verified: boolean
    } | null
    nightStrip: {
      title: string
      currency: string
      monthTargetMinor: number
      totalConfirmedMinor: number
      totalShortageMinor: number
      tonight: ClaimDay | null
      days: ClaimDay[]
    } | null
    verifiedPayment: {
      label: string
      details: { upiId?: string }
    } | null
    paymentMethods: VerifiedPayment[]
    paymentsPausedForReview: boolean
  }

  let data = $state<EventDetail | null>(null)
  let loading = $state(true)
  let error = $state('')
  let qrDataUrl = $state('')
  let liveUrl = $state('')
  let showContributionSheet = $state(false)
  let activeClaimDay = $state<ClaimDay | null>(null)
  let selectedPaymentMethodId = $state('')
  let showReport = $state(false)
  let reportSuccess = $state('')

  const id = $derived($page.params.id ?? '')

  async function loadEvent() {
    const showLoading = !data
    if (showLoading) loading = true
    try {
      const res = await apiFetch<EventDetail>(`/v1/events/${id}`)
      data = res.data
      if (activeClaimDay && data.nightStrip) {
        activeClaimDay =
          data.nightStrip.days.find((day) => day.id === activeClaimDay?.id) ?? activeClaimDay
      }
      const targetPath = res.data.masjid ? `/masjid/${res.data.masjid.slug}` : `/events/${id}`
      liveUrl = `${window.location.origin}${targetPath}`
      qrDataUrl = await QRCode.toDataURL(liveUrl, {
        width: 320,
        margin: 2,
        color: { dark: '#14201B', light: '#F7F6F2' },
      })
    } catch (err) {
      error = err instanceof Error ? err.message : 'Could not load this event.'
    } finally {
      if (showLoading) loading = false
    }
  }

  onMount(loadEvent)

  function openContributionSheet(paymentMethodId = '') {
    selectedPaymentMethodId = paymentMethodId
    showContributionSheet = true
  }

  function onReportSubmitted() {
    reportSuccess = 'Thank you. OMN staff will review your report.'
    showReport = false
  }

  function downloadPosterPng() {
    if (!data || !qrDataUrl) return
    const canvas = document.createElement('canvas')
    canvas.width = 900
    canvas.height = 1200
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.fillStyle = '#F7F6F2'
    ctx.fillRect(0, 0, 900, 1200)
    ctx.strokeStyle = '#14201B'
    ctx.lineWidth = 4
    ctx.strokeRect(36, 36, 828, 1128)

    ctx.fillStyle = '#0F4C3A'
    ctx.fillRect(72, 80, 180, 36)
    ctx.fillStyle = '#F7F6F2'
    ctx.font = '600 18px Inter, sans-serif'
    ctx.fillText('VERIFIED MASJID', 86, 104)

    ctx.fillStyle = '#14201B'
    ctx.font = '600 44px Georgia, serif'
    ctx.fillText(data.masjid?.name ?? 'Open Masjid Network', 72, 184, 756)

    ctx.font = '400 26px Inter, sans-serif'
    ctx.fillText(data.event.title, 72, 240, 756)

    ctx.font = '400 20px Inter, sans-serif'
    ctx.fillStyle = '#3A4742'
    ctx.fillText('Scan to see tonight’s live shortage and contribute directly.', 72, 290, 756)

    const img = new Image()
    img.onload = () => {
      ctx.strokeStyle = '#14201B'
      ctx.lineWidth = 2
      ctx.strokeRect(250, 350, 400, 400)
      ctx.drawImage(img, 260, 360, 380, 380)

      ctx.fillStyle = '#14201B'
      ctx.font = '500 22px Inter, sans-serif'
      if (data?.verifiedPayment?.details.upiId) {
        ctx.fillText(`Verified UPI: ${data.verifiedPayment.details.upiId}`, 72, 840)
      }
      ctx.font = '400 18px Inter, sans-serif'
      ctx.fillText(liveUrl, 72, 886, 756)
      ctx.fillText('Open Masjid Network — Platform never holds money.', 72, 1100)

      const a = document.createElement('a')
      a.href = canvas.toDataURL('image/png')
      a.download = `${data?.masjid?.slug ?? 'omn'}-qr-poster.png`
      a.click()
    }
    img.src = qrDataUrl
  }
</script>

<div class="container" style="padding-top: 28px;">
  {#if loading}
    <p class="muted">Loading event…</p>
  {:else if !data}
    <div class="notice" role="alert"><strong>Notice</strong><span>{error || 'Event not found.'}</span><a href="/">Return to community posts</a></div>
  {:else}
    {#if data.masjid}
      <a href="/masjid/{data.masjid.slug}" class="muted" style="font-size: 14px;">
        Back to {data.masjid.name}
      </a>
    {/if}

    <div class="event-report-control">
      <PublicShareAction
        href={`/events/${data.event.id}`}
        title={data.event.title}
        text={data.masjid ? `${data.event.title} at ${data.masjid.name}` : data.event.title}
      />
      <button
        type="button"
        class="btn btn-sm"
        aria-expanded={showReport}
        aria-controls={`event-report-${data.event.id}`}
        onclick={() => {
          showReport = !showReport
          reportSuccess = ''
        }}
      >
        {showReport ? 'Close report form' : 'Report this event'}
      </button>
    </div>
    {#if reportSuccess}
      <div class="notice notice-pine" role="status" style="margin-top: 12px;">
        <span>{reportSuccess}</span>
      </div>
    {/if}
    {#if showReport}
      <PublicReportForm
        formId={`event-report-${data.event.id}`}
        targetType="event"
        targetId={data.event.id}
        targetName={data.event.title}
        onCancel={() => (showReport = false)}
        onSubmitted={onReportSubmitted}
      />
    {/if}

    <section class="section" style="padding-top: 16px;">
      <div class="two-col">
        <div>
          <h1>{data.event.title}</h1>
          <div style="margin-top: 8px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
            <span class="badge">{data.event.type.replace('_', ' ')}</span>
          </div>
          {#if data.masjid}
            <p class="muted" style="margin-top: 8px;">
              {data.masjid.name}, {data.masjid.address}
            </p>
            <p class="muted event-location" style="margin-top: 4px;">
              <CountryLocation city={data.masjid.city} country={data.masjid.country} />
            </p>
          {/if}
          {#if data.event.description}
            <p style="margin-top: 14px;">{data.event.description}</p>
          {/if}
          {#if data.event.goalMinor > 0 && data.funding}
            <section class="event-funding-card" aria-labelledby="event-funding-title">
              <div class="funding-heading">
                <div>
                  <div class="funding-title">
                    <Mascot variant="badge" size={24} />
                    <h2 id="event-funding-title">Giving progress</h2>
                  </div>
                  <p class="muted">Only masjid-confirmed transfers count as raised.</p>
                </div>
                <button
                  type="button"
                  class="btn btn-primary btn-pill"
                  disabled={data.paymentsPausedForReview || data.paymentMethods.length === 0}
                  onclick={() => openContributionSheet()}
                >
                  {#if data.paymentsPausedForReview}
                    Giving paused
                  {:else if data.paymentMethods.length === 0}
                    No approved methods
                  {:else}
                    {data.nightStrip ? 'Support Ramadan fund' : 'Support this need'}
                  {/if}
                </button>
              </div>
              {#if data.nightStrip}
                <p class="muted giving-scope-note">
                  This supports the overall Ramadan fund. To give to a specific night, select it in the calendar below.
                </p>
              {/if}
              <div
                class="progress-track"
                role="progressbar"
                aria-label="{data.funding.fundedPercentage}% of target confirmed"
                aria-valuenow={data.funding.fundedPercentage}
                aria-valuemin="0"
                aria-valuemax="100"
              >
                <div class="progress-fill" style="width: {Math.min(100, Math.max(0, data.funding.fundedPercentage))}%;"></div>
              </div>
              <div class="funding-metrics">
                <strong class="num">{formatMoney(data.funding.confirmedMinor, data.funding.currency)} raised</strong>
                <span class="muted num">of {formatMoney(data.funding.goalMinor, data.funding.currency)}</span>
              </div>
              {#if data.funding.pendingMinor > 0}
                <p class="muted pending-metric">{formatMoney(data.funding.pendingMinor, data.funding.currency)} reported, awaiting masjid confirmation</p>
              {/if}
              {#if data.paymentsPausedForReview}
                <p class="muted pending-metric">
                  Payment details are under OMN staff review. Methods are hidden and giving is paused until re-approved.
                </p>
              {:else if data.paymentMethods.length === 0}
                <p class="muted pending-metric">
                  Direct giving is unavailable until this verified masjid has an approved payment method.
                </p>
              {:else}
                <div class="accepted-payment-methods" aria-labelledby="accepted-payment-methods-title">
                  <div class="accepted-payment-heading">
                    <div>
                      <h3 id="accepted-payment-methods-title">Accepted payment methods</h3>
                      <p class="muted">Choose an approved option to view its instructions.</p>
                    </div>
                    <span class="badge badge-verified">Approved</span>
                  </div>
                  <div class="accepted-payment-list">
                    {#each data.paymentMethods as method (method.id)}
                      <button
                        class="accepted-payment-option"
                        type="button"
                        aria-label="View {paymentMethodTypeLabel(method.type)} instructions for {method.label}"
                        onclick={() => openContributionSheet(method.id)}
                      >
                        <span class="accepted-payment-copy">
                          <span class="payment-type-label">{paymentMethodTypeLabel(method.type)}</span>
                          <strong class="payment-method-name">{method.label}</strong>
                        </span>
                        <span class="accepted-payment-action">
                          View instructions <span aria-hidden="true">→</span>
                        </span>
                      </button>
                    {/each}
                  </div>
                </div>
              {/if}
            </section>
          {/if}
          {#if data.event.imageUrl}
            <figure class="event-image">
              <img src={data.event.imageUrl} alt="Image for {data.event.title}" />
            </figure>
          {:else}
            <div class="event-fallback" aria-label="No image provided for this post">
              <Mascot variant="badge" size={48} /><span>No image provided</span>
            </div>
          {/if}

          {#if data.nightStrip}
            <div style="margin-top: 24px;">
              <h3 style="margin-bottom: 4px;">Choose a night to give</h3>
              <p class="muted night-choice-note">
                Select a night to give toward its remaining needs. Your contribution will be recorded for that night and await masjid confirmation.
              </p>
              <NightStrip
                view="calendar"
                days={data.nightStrip.days}
                currency={data.nightStrip.currency}
                selectedDayNumber={activeClaimDay?.dayNumber ?? null}
                onSelect={(day) => {
                  const fullDay = data?.nightStrip?.days.find((item) => item.dayNumber === day.dayNumber)
                  if (fullDay) activeClaimDay = fullDay
                }}
              />
              <p class="muted num" style="font-size: 14px; margin-top: 10px;">
                Confirmed: {formatMoney(data.nightStrip.totalConfirmedMinor, data.nightStrip.currency)}
                · Remaining: {formatMoney(data.nightStrip.totalShortageMinor, data.nightStrip.currency)}
              </p>
            </div>
          {/if}
        </div>

        <div class="panel poster-box">
          <h3>Event QR poster</h3>
          <p class="muted" style="font-size: 14px; margin-top: 4px; margin-bottom: 16px;">
            Print and place on the masjid noticeboard. Scanning opens live gaps for tonight.
          </p>

          {#if qrDataUrl}
            <div class="poster-preview">
              <div class="badge badge-verified poster-verified"><Mascot variant="badge" size={16} /> Verified masjid</div>
              <div style="font-family: var(--font-serif); font-size: 20px; font-weight: 600;">
                {data.masjid?.name}
              </div>
              <div class="muted" style="font-size: 14px; margin-bottom: 12px;">
                {data.event.title}
              </div>
              <img
                src={qrDataUrl}
                alt="Event QR code"
                width="200"
                height="200"
                style="border: 1px solid var(--line-strong); display: block;"
              />
              {#if data.verifiedPayment?.details.upiId}
                <div class="num" style="font-size: 14px; margin-top: 10px;">
                  Verified UPI: <strong>{data.verifiedPayment.details.upiId}</strong>
                </div>
              {/if}
            </div>
          {/if}

          <div style="display: flex; gap: 8px; margin-top: 16px; flex-wrap: wrap;">
            <button type="button" class="btn btn-primary" onclick={downloadPosterPng}>
              Download PNG poster
            </button>
            <button type="button" class="btn" onclick={() => window.print()}>Print / Save PDF</button>
          </div>
        </div>
      </div>
    </section>
    {#if showContributionSheet && data.masjid && data.event.goalMinor > 0}
      <EventContributionSheet
        eventId={data.event.id}
        eventTitle={data.event.title}
        masjidName={data.masjid.name}
        currency={data.event.currency}
        paymentMethods={data.paymentMethods}
        paymentsPaused={data.paymentsPausedForReview}
        initialPaymentMethodId={selectedPaymentMethodId}
        onClose={() => (showContributionSheet = false)}
        onContributionSubmitted={loadEvent}
      />
    {/if}
    {#if activeClaimDay && data.nightStrip && data.masjid}
      <ClaimSheet
        day={activeClaimDay}
        masjidName={data.masjid.name}
        currency={data.nightStrip.currency}
        paymentMethods={data.paymentMethods}
        paymentsPaused={data.paymentsPausedForReview}
        hasApprovedPaymentMethods={data.paymentMethods.length > 0}
        onClose={() => (activeClaimDay = null)}
        onClaimUpdated={loadEvent}
      />
    {/if}
  {/if}
</div>

<style>
  .event-report-control { display:flex; justify-content:flex-end; align-items:flex-start; gap:var(--space-xs); flex-wrap:wrap; margin-top:10px; }
  @media (max-width: 640px) { .event-report-control { justify-content:flex-start; } }
  .event-funding-card { display: flex; flex-direction: column; gap: var(--space-md); margin-top: var(--space-lg); padding: var(--space-lg); border: var(--rule-hair) solid var(--color-rule); border-radius: var(--radius-lg); background: var(--color-surface); box-shadow: var(--shadow-sm); }
  .funding-heading { display: flex; justify-content: space-between; align-items: flex-start; gap: var(--space-md); flex-wrap: wrap; }
  .funding-heading h2 { font-size: var(--text-title); }
  .funding-title { display: flex; align-items: center; gap: var(--space-xs); }
  .funding-heading p, .pending-metric { font-size: var(--text-xs); }
  .giving-scope-note, .night-choice-note { font-size: var(--text-xs); line-height: 1.5; }
  .night-choice-note { margin: 0 0 var(--space-sm); }
  .funding-metrics { display: flex; justify-content: space-between; gap: var(--space-sm); font-size: var(--text-sm); }
  .pending-metric { margin-top: calc(var(--space-sm) * -1); }
  .accepted-payment-methods {
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
    padding-top: var(--space-sm);
    border-top: var(--rule-hair) solid var(--color-rule);
  }
  .accepted-payment-heading {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-sm);
  }
  .accepted-payment-heading h3 { font-size: var(--text-sm); }
  .accepted-payment-heading p { margin-top: 3px; font-size: var(--text-xs); }
  .accepted-payment-list {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: var(--space-xs);
  }
  .accepted-payment-option {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-sm);
    min-width: 0;
    min-height: 64px;
    padding: var(--space-sm) var(--space-md);
    border: var(--rule-hair) solid var(--color-rule);
    border-radius: var(--radius-md);
    background: var(--color-paper-2);
    color: var(--color-ink);
    text-align: left;
    cursor: pointer;
    transition: border-color var(--dur-short) var(--ease-out), background-color var(--dur-short) var(--ease-out);
  }
  .accepted-payment-option:hover,
  .accepted-payment-option:focus-visible {
    border-color: var(--color-accent);
    background: var(--color-surface);
  }
  .accepted-payment-copy { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .payment-type-label { color: var(--color-forest); font-size: var(--text-xs); font-weight: 700; }
  .payment-method-name { overflow-wrap: anywhere; font-size: var(--text-xs); }
  .accepted-payment-action {
    flex-shrink: 0;
    color: var(--color-accent);
    font-size: var(--text-2xs);
    font-weight: 700;
    white-space: nowrap;
  }
  .two-col {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 380px;
    gap: var(--space-lg);
    align-items: start;
  }

  .poster-preview {
    border: var(--rule-hair) solid var(--color-rule);
    border-radius: var(--radius-md);
    padding: var(--space-md);
    background: var(--color-paper-2);
  }
  .event-image { margin: var(--space-lg) 0 0; border: var(--rule-hair) solid var(--color-rule); border-radius: var(--radius-lg); overflow: hidden; box-shadow: var(--shadow-sm); }
  .event-image img { display: block; width: 100%; max-height: 460px; object-fit: cover; }
  .event-fallback { margin-top: var(--space-lg); min-height: 220px; border: var(--rule-hair) solid var(--color-rule); border-radius: var(--radius-lg); background: var(--color-accent-soft); display: flex; flex-direction: column; gap: var(--space-xs); align-items: center; justify-content: center; color: var(--color-accent); font-size: var(--text-xs); }
  .poster-verified { display: inline-flex; align-items: center; gap: var(--space-2xs); }

  @media (max-width: 860px) {
    .two-col {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (max-width: 560px) {
    .funding-heading { flex-direction: column; }
    .funding-heading .btn { width: 100%; }
  }
</style>
