<script lang="ts">
  import { page } from '$app/stores'
  import { onMount } from 'svelte'
  import QRCode from 'qrcode'
  import { apiFetch, formatMoney } from '$lib/api'
  import NightStrip from '$lib/components/NightStrip.svelte'
  import type { ClaimDay } from '$lib/components/ClaimSheet.svelte'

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
    masjid: {
      id: string
      name: string
      slug: string
      city: string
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
  }

  let data = $state<EventDetail | null>(null)
  let loading = $state(true)
  let error = $state('')
  let qrDataUrl = $state('')
  let liveUrl = $state('')

  const id = $derived($page.params.id ?? '')

  onMount(async () => {
    try {
      const res = await apiFetch<EventDetail>(`/v1/events/${id}`)
      data = res.data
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
      loading = false
    }
  })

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
    <p class="muted">Loading event...</p>
  {:else if !data}
    <div class="notice" role="alert"><strong>!</strong><span>{error || 'Event not found.'}</span><a href="/">Return to community posts</a></div>
  {:else}
    {#if data.masjid}
      <a href="/masjid/{data.masjid.slug}" class="muted" style="font-size: 14px;">
        &larr; Back to {data.masjid.name}
      </a>
    {/if}

    <section class="section" style="padding-top: 16px;">
      <div class="two-col">
        <div>
          <span class="badge">{data.event.type.replace('_', ' ')}</span>
          <h1 style="margin-top: 10px;">{data.event.title}</h1>
          {#if data.masjid}
            <p class="muted" style="margin-top: 6px;">
              {data.masjid.name} — {data.masjid.address}
            </p>
          {/if}
          {#if data.event.description}
            <p style="margin-top: 14px;">{data.event.description}</p>
          {/if}
          {#if data.event.imageUrl}
            <figure class="event-image">
              <img src={data.event.imageUrl} alt="Image for {data.event.title}" />
            </figure>
          {:else}
            <div class="event-fallback" aria-label="No image provided for this post">
              <span class="fallback-mark">OMN</span><span>No image provided</span>
            </div>
          {/if}

          {#if data.nightStrip}
            <div style="margin-top: 24px;">
              <h3 style="margin-bottom: 12px;">30-night calendar</h3>
              <NightStrip view="calendar" days={data.nightStrip.days} currency={data.nightStrip.currency} />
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
              <div class="badge badge-verified" style="margin-bottom: 8px;">Verified masjid</div>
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
  {/if}
</div>

<style>
  .two-col {
    display: grid;
    grid-template-columns: 1fr 380px;
    gap: 32px;
    align-items: start;
  }

  .poster-preview {
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    padding: 18px;
    background: var(--paper);
  }
  .event-image { margin: 22px 0 0; border: 1px solid var(--line); border-radius: var(--radius-lg); overflow: hidden; box-shadow: var(--shadow-sm); }
  .event-image img { display: block; width: 100%; max-height: 460px; object-fit: cover; }
  .event-fallback { margin-top: 22px; min-height: 220px; border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--pine-soft); display: flex; flex-direction: column; gap: 8px; align-items: center; justify-content: center; color: var(--pine); font-size: 13px; }
  .fallback-mark { font-family: var(--font-serif); font-size: 32px; letter-spacing: .14em; }

  @media (max-width: 860px) {
    .two-col {
      grid-template-columns: 1fr;
    }
  }
</style>
