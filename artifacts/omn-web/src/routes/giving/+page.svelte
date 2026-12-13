<script lang="ts">
  import { onMount } from 'svelte'
  import { ApiRequestError, apiFetch, formatMoney } from '$lib/api'
  import type { MyGivingHistory } from '@workspace/api-client-react'

  type GivingStatusTone = 'awaiting' | 'confirmed' | 'closed'

  interface GivingRow {
    id: string
    kindLabel: string
    campaign: string
    supportingText: string
    masjidName: string
    amount: string
    statusLabel: string
    statusTone: GivingStatusTone
    submittedAt: string | Date
    targetDate?: string | Date
  }

  let history = $state<MyGivingHistory | null>(null)
  let loading = $state(true)
  let refreshing = $state(false)
  let signedOut = $state(false)
  let errorMessage = $state('')
  let refreshError = $state('')
  let lastUpdated = $state<Date | null>(null)
  let requestInFlight = false

  const records = $derived.by((): GivingRow[] => {
    if (!history) return []

    const eventRows: GivingRow[] = history.eventContributions.map((record) => ({
      id: `event-${record.id}`,
      kindLabel: 'Event contribution',
      campaign: record.eventTitle,
      supportingText: 'Direct contribution',
      masjidName: record.masjidName,
      amount: formatMoney(record.amountMinor, record.currency),
      statusLabel: eventStatusLabel(record.status),
      statusTone: record.status === 'pending' ? 'awaiting' : record.status === 'confirmed' ? 'confirmed' : 'closed',
      submittedAt: record.createdAt,
    }))

    const ramadanRows: GivingRow[] = history.ramadanClaims.map((record) => ({
      id: `ramadan-${record.id}`,
      kindLabel: 'Ramadan claim',
      campaign: record.programTitle,
      supportingText: `${record.eventTitle} · Night ${record.dayNumber}`,
      masjidName: record.masjidName,
      amount:
        record.kind === 'money'
          ? formatMoney(record.amountMinor, record.currency)
          : quantityLabel(record.quantity, record.kind),
      statusLabel: claimStatusLabel(record.status, record.kind),
      statusTone:
        record.status === 'confirmed'
          ? 'confirmed'
          : record.status === 'pledged' || record.status === 'paid'
            ? 'awaiting'
            : 'closed',
      submittedAt: record.createdAt,
      targetDate: record.dayDate,
    }))

    return [...eventRows, ...ramadanRows].sort(
      (a, b) =>
        new Date(b.submittedAt instanceof Date ? b.submittedAt.getTime() : b.submittedAt).getTime() -
        new Date(a.submittedAt instanceof Date ? a.submittedAt.getTime() : a.submittedAt).getTime(),
    )
  })

  function eventStatusLabel(status: string): string {
    if (status === 'pending') return 'Submitted · awaiting confirmation'
    if (status === 'confirmed') return 'Confirmed by masjid'
    if (status === 'rejected') return 'Rejected by masjid'
    return 'Status unavailable'
  }

  function claimStatusLabel(status: string, kind: string): string {
    if (status === 'pledged') {
      return kind === 'money' ? 'Submitted · awaiting payment' : 'Submitted · awaiting confirmation'
    }
    if (status === 'paid') return 'Awaiting masjid confirmation'
    if (status === 'confirmed') return 'Confirmed by masjid'
    if (status === 'rejected') return 'Rejected by masjid'
    if (status === 'cancelled') return 'Cancelled'
    if (status === 'expired') return 'Expired · payment was not marked sent'
    return 'Status unavailable'
  }

  function quantityLabel(quantity: number, kind: string): string {
    if (kind === 'meals') return `${quantity} ${quantity === 1 ? 'meal' : 'meals'}`
    if (kind === 'water') return `${quantity} ${quantity === 1 ? 'water pack' : 'water packs'}`
    if (kind === 'volunteer') return `${quantity} ${quantity === 1 ? 'volunteer shift' : 'volunteer shifts'}`
    return `${quantity} ${kind}`
  }

  function formatDate(value: string | Date, dateOnly = false): string {
    const date =
      value instanceof Date
        ? value
        : new Date(dateOnly ? `${value}T00:00:00Z` : value)
    if (Number.isNaN(date.getTime())) return 'Date unavailable'
    return new Intl.DateTimeFormat('en', {
      dateStyle: 'medium',
      ...(dateOnly ? { timeZone: 'UTC' } : {}),
    }).format(date)
  }

  async function loadHistory(background = false) {
    if (requestInFlight) return
    requestInFlight = true
    errorMessage = ''
    refreshError = ''
    if (background && history) refreshing = true
    else loading = true

    try {
      const session = await apiFetch<{ user: unknown | null }>('/v1/auth/me?audience=web')
      if (!session.data.user) {
        signedOut = true
        history = null
        lastUpdated = null
        return
      }

      const response = await apiFetch<MyGivingHistory>('/v1/me/giving')
      history = response.data
      signedOut = false
      lastUpdated = new Date()
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === 'UNAUTHORIZED') {
        signedOut = true
        history = null
      } else if (background && history) {
        refreshError = error instanceof Error ? error.message : 'Could not refresh giving status.'
      } else {
        errorMessage = error instanceof Error ? error.message : 'Could not load your giving history.'
      }
    } finally {
      requestInFlight = false
      loading = false
      refreshing = false
    }
  }

  onMount(() => {
    void loadHistory()
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void loadHistory(true)
    }
    const interval = window.setInterval(refreshWhenVisible, 45_000)
    window.addEventListener('focus', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)

    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  })
</script>

<svelte:head>
  <title>My Giving — Open Masjid Network</title>
  <meta
    name="description"
    content="Privately check the status of event contributions and Ramadan claims linked to your Open Masjid Network account."
  />
</svelte:head>

<div class="container giving-page">
  <header class="giving-header">
    <p class="eyebrow">Your account</p>
    <h1>My Giving</h1>
    <p class="muted">Check the status of contributions and Ramadan claims linked to your account.</p>
  </header>

  {#if loading}
    <section class="panel history-state" aria-live="polite" data-testid="giving-loading">
      <span class="loading-mark" aria-hidden="true"></span>
      <p>Loading your giving history…</p>
    </section>
  {:else if signedOut}
    <section class="panel history-state" data-testid="giving-signed-out">
      <span class="state-mark" aria-hidden="true">OMN</span>
      <h2>Sign in to see your giving history</h2>
      <p class="muted">
        Contributions made while signed in are saved here. Guest giving is still available, but guest records are not linked to an account.
      </p>
      <a href="/account?next=%2Fgiving" class="btn btn-primary" data-testid="giving-sign-in">Sign in or create an account</a>
    </section>
  {:else if errorMessage}
    <section class="panel history-state" role="alert" data-testid="giving-error">
      <h2>We couldn’t load your giving history</h2>
      <p class="muted">{errorMessage}</p>
      <button type="button" class="btn btn-primary" onclick={() => void loadHistory()} data-testid="giving-retry">
        Try again
      </button>
    </section>
  {:else if records.length === 0}
    <section class="panel history-state" data-testid="giving-empty">
      <span class="state-mark" aria-hidden="true">OMN</span>
      <h2>Your giving history will appear here</h2>
      <p class="muted">
        When you give while signed in, you can track your contributions to masjids, Ramadan needs, and events here.
      </p>
      <a href="/discover" class="btn btn-primary" data-testid="giving-discover">Explore masjids and community needs</a>
    </section>
  {:else}
    <div class="history-toolbar">
      <div>
        <p class="history-count">{records.length} {records.length === 1 ? 'record' : 'records'}</p>
        {#if lastUpdated}
          <p class="muted history-updated">Updated {formatDate(lastUpdated.toISOString())}</p>
        {/if}
      </div>
      <button
        type="button"
        class="btn btn-sm"
        onclick={() => void loadHistory(true)}
        disabled={refreshing}
        data-testid="giving-refresh"
      >
        {refreshing ? 'Checking…' : 'Refresh statuses'}
      </button>
    </div>
    {#if refreshError}
      <p class="refresh-error" role="status">{refreshError} Showing the last loaded results.</p>
    {/if}
    <ul class="history-list" aria-label="Your giving history">
      {#each records as record (record.id)}
        <li class="panel history-record" data-testid="giving-record-{record.id}">
          <div class="record-main">
            <div class="record-heading">
              <span class="badge">{record.kindLabel}</span>
              <h2>{record.campaign}</h2>
            </div>
            <p class="record-masjid">{record.masjidName}</p>
            <p class="muted record-context">{record.supportingText}</p>
            {#if record.targetDate}
              <p class="muted record-date">For {formatDate(record.targetDate, true)}</p>
            {/if}
          </div>
          <div class="record-aside">
            <strong class="record-amount">{record.amount}</strong>
            <span class="status-badge" class:awaiting={record.statusTone === 'awaiting'} class:confirmed={record.statusTone === 'confirmed'} class:closed={record.statusTone === 'closed'}>
              {record.statusLabel}
            </span>
            <span class="muted record-date">Submitted {formatDate(record.submittedAt)}</span>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .giving-page { max-width:960px; padding-top:clamp(30px, 6vw, 68px); padding-bottom:clamp(48px, 8vw, 88px); }
  .giving-header { margin-bottom:var(--space-xl); }
  .eyebrow { color:var(--color-accent); font-size:var(--text-xs); font-weight:750; letter-spacing:.12em; text-transform:uppercase; }
  .giving-header h1 { margin-top:var(--space-xs); font-size:clamp(34px, 5vw, 54px); }
  .giving-header > p:last-child { max-width:620px; margin-top:var(--space-sm); font-size:var(--text-sm); line-height:1.6; }
  .history-state { min-height:260px; display:flex; flex-direction:column; align-items:flex-start; justify-content:center; gap:var(--space-sm); padding:clamp(22px, 5vw, 40px); }
  .history-state h2 { font-size:var(--text-title); }
  .history-state p { max-width:620px; line-height:1.6; }
  .history-state .btn { margin-top:var(--space-xs); min-height:44px; }
  .state-mark { display:grid; place-items:center; width:42px; height:42px; border-radius:14px; background:var(--color-lime-soft); color:var(--color-forest); font-size:11px; font-weight:850; }
  .loading-mark { width:28px; height:28px; border:3px solid var(--color-lime-line); border-top-color:var(--color-forest); border-radius:50%; animation:spin 850ms linear infinite; }
  @keyframes spin { to { transform:rotate(360deg); } }
  .history-toolbar { display:flex; align-items:center; justify-content:space-between; gap:var(--space-md); margin-bottom:var(--space-md); }
  .history-count { color:var(--color-forest); font-weight:750; }
  .history-updated { margin-top:3px; font-size:var(--text-2xs); }
  .refresh-error { margin-bottom:var(--space-sm); color:var(--color-amber); font-size:var(--text-xs); }
  .history-list { display:grid; gap:var(--space-sm); padding:0; margin:0; list-style:none; }
  .history-record { display:grid; grid-template-columns:minmax(0, 1fr) auto; align-items:center; gap:var(--space-lg); padding:clamp(16px, 3vw, 24px); }
  .record-main { min-width:0; }
  .record-heading { display:flex; align-items:center; gap:var(--space-sm); flex-wrap:wrap; }
  .record-heading h2 { min-width:0; font-size:var(--text-title); overflow-wrap:anywhere; }
  .record-masjid { margin-top:var(--space-sm); color:var(--color-forest); font-size:var(--text-sm); font-weight:700; }
  .record-context,.record-date { margin-top:4px; font-size:var(--text-xs); line-height:1.45; }
  .record-aside { display:flex; flex-direction:column; align-items:flex-end; gap:var(--space-xs); text-align:right; }
  .record-amount { font-family:var(--font-serif-accent); font-size:clamp(18px, 2.6vw, 23px); color:var(--color-ink); }
  .status-badge { display:inline-flex; align-items:center; max-width:100%; padding:6px 9px; border:1px solid var(--color-rule); border-radius:var(--radius-pill); background:var(--color-paper-2); color:var(--color-ink-2); font-size:var(--text-2xs); font-weight:700; line-height:1.35; }
  .status-badge.awaiting { border-color:var(--color-lime-line); background:var(--color-lime-soft); color:var(--color-forest); }
  .status-badge.confirmed { border-color:var(--color-accent-line); background:var(--color-accent-soft); color:var(--color-accent); }
  .status-badge.closed { background:var(--color-paper-2); color:var(--color-muted); }
  @media (max-width:640px) {
    .history-toolbar { align-items:flex-start; }
    .history-toolbar .btn { min-height:42px; }
    .history-record { grid-template-columns:minmax(0, 1fr); align-items:start; gap:var(--space-md); }
    .record-aside { align-items:flex-start; text-align:left; padding-top:var(--space-sm); border-top:1px solid var(--color-rule); }
    .record-heading h2 { flex:1 1 100%; }
  }
  @media (prefers-reduced-motion:reduce) {
    .loading-mark { animation:none; }
  }
</style>
