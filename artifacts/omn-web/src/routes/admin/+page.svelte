<script lang="ts">
  import { onDestroy, onMount } from 'svelte'
  import { ApiRequestError, apiBlob, apiFetch, formatMoney } from '$lib/api'
  import OmnLogo from '$lib/components/OmnLogo.svelte'
  import LaunchGoodLogo from '$lib/components/LaunchGoodLogo.svelte'
  import { groupRecords } from '$lib/table-groups'
  import { demoShortcuts } from '$lib/demo-shortcuts'

  interface LaunchGoodStatus {
    configured: boolean
    apiBaseUrl: string
    scopes: string[]
    tokenCached: boolean
    tokenExpiresAt: string | null
    rateLimit: {
      limit: number | null
      remaining: number | null
      resetSeconds: number | null
      observedAt: string
    } | null
    lastError: string | null
    featuredCount: number
    lastFeaturedSyncAt: string | null
  }

  interface LaunchGoodSearchCampaign {
    id: string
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
    isFeatured?: boolean
  }

  interface LaunchGoodFeaturedCampaign extends Omit<LaunchGoodSearchCampaign, 'isFeatured'> {
    externalId: string
    sourceLabel: string
    lastSyncedAt: string
  }

  let adminUser = $state<{ email: string; name: string; mfaVerified: boolean } | null>(null)
  let email = $state('')
  let password = $state('')
  let showAdminPassword = $state(false)
  let resendAvailable = $state(false)
  let resendSubmitting = $state(false)
  let mfaCode = $state('')
  let errorMsg = $state('')
  let statusMsg = $state('')
  let loading = $state(true)

  let tab = $state<'cases' | 'payments' | 'reports' | 'masjids' | 'launchgood' | 'audit'>('cases')
  let overview = $state<any>(null)
  let callNotesByCase = $state<Record<string, string>>({})
  let previewUrl = $state('')
  let previewName = $state('')
  let previewMime = $state('')
  let previewLoading = $state(false)
  let previewError = $state('')
  let previewRequest = 0

  // LaunchGood admin state (MFA-gated, read-only upstream)
  let lgStatus = $state<LaunchGoodStatus | null>(null)
  let lgFeatured = $state<LaunchGoodFeaturedCampaign[]>([])
  let lgSearchResults = $state<LaunchGoodSearchCampaign[]>([])
  let lgSearchMeta = $state<{ limit: number; offset: number; hasMore: boolean; total?: number } | null>(null)
  let lgQuery = $state('')
  let lgCategory = $state('')
  let lgSort = $state('')
  let lgZakatOnly = $state(false)
  let lgLoading = $state(false)
  let lgSearching = $state(false)
  let lgError = $state('')
  let lgBusyId = $state('')

  const lgCategories = [
    { value: '', label: 'All categories' },
    { value: 'mosque-community', label: 'Mosque & Community' },
    { value: 'food-water', label: 'Food & Water' },
    { value: 'emergency-relief', label: 'Emergency Relief' },
    { value: 'orphans', label: 'Orphans' },
    { value: 'education', label: 'Education' },
    { value: 'health', label: 'Health' },
    { value: 'refugee', label: 'Refugees' },
    { value: 'women', label: 'Women' },
    { value: 'qurbani', label: 'Qurbani' },
  ]

  const verificationGroups = $derived(
    groupRecords(
      overview?.cases ?? [],
      [
        {
          key: 'needs_review',
          label: 'Needs staff review',
          matches: (record: any) => ['submitted', 'in_review'].includes(record.status),
        },
        { key: 'needs_info', label: 'Waiting for information', matches: (record: any) => record.status === 'needs_info' },
        { key: 'approved', label: 'Approved', matches: (record: any) => record.status === 'approved' },
        { key: 'rejected', label: 'Rejected', matches: (record: any) => record.status === 'rejected' },
      ],
      'Other verification statuses',
    ),
  )
  const paymentReviewGroups = $derived(
    groupRecords(
      overview?.paymentReviews ?? [],
      [
        { key: 'pending', label: 'Needs review', matches: (record: any) => record.status === 'pending' },
        { key: 'verified', label: 'Verified', matches: (record: any) => record.status === 'verified' },
        { key: 'rejected', label: 'Rejected', matches: (record: any) => record.status === 'rejected' },
      ],
      'Other payment statuses',
    ),
  )
  const reportGroups = $derived(
    groupRecords(
      overview?.reports ?? [],
      [
        { key: 'open', label: 'Open reports', matches: (record: any) => record.status === 'open' },
        { key: 'resolved', label: 'Resolved', matches: (record: any) => record.status === 'resolved' },
        { key: 'dismissed', label: 'Dismissed', matches: (record: any) => record.status === 'dismissed' },
      ],
      'Other report statuses',
    ),
  )
  const masjidGroups = $derived(
    groupRecords(
      overview?.masjids ?? [],
      [
        { key: 'pending', label: 'Pending verification', matches: (record: any) => record.status === 'pending' },
        { key: 'verified', label: 'Verified', matches: (record: any) => record.status === 'verified' },
        { key: 'suspended', label: 'Suspended', matches: (record: any) => record.status === 'suspended' },
      ],
      'Other masjid statuses',
    ),
  )
  const auditGroups = $derived.by(() => {
    const logs = overview?.auditLogs ?? []
    const entityTypes = [...new Set<string>(logs.map((log: any) => String(log.entityType || 'other')))].sort()
    return groupRecords(
      logs,
      entityTypes.map((entityType) => ({
        key: entityType,
        label: entityType.replaceAll('_', ' '),
        matches: (log: any) => String(log.entityType || 'other') === entityType,
      })),
    )
  })

  async function loadAdmin() {
    loading = true
    try {
      const me = await apiFetch<{ user: { email: string; name: string; mfaVerified: boolean } | null }>(
        '/v1/auth/me?audience=admin',
      )
      adminUser = me.data.user
      if (adminUser && adminUser.mfaVerified) {
        const [ov, lgSt, lgFeat] = await Promise.all([
          apiFetch<any>('/v1/admin/overview'),
          apiFetch<LaunchGoodStatus>('/v1/admin/launchgood/status').catch(() => null),
          apiFetch<LaunchGoodFeaturedCampaign[]>('/v1/admin/launchgood/featured').catch(() => null),
        ])
        overview = ov.data
        lgStatus = lgSt?.data ?? null
        lgFeatured = lgFeat?.data ?? []
        for (const vc of ov.data.cases) {
          if (callNotesByCase[vc.id] === undefined) {
            callNotesByCase[vc.id] = vc.callNotes || ''
          }
        }
      }
    } catch {
      overview = null
    } finally {
      loading = false
    }
  }

  async function refreshLaunchGoodAdmin() {
    lgLoading = true
    lgError = ''
    try {
      const [st, feat] = await Promise.all([
        apiFetch<LaunchGoodStatus>('/v1/admin/launchgood/status'),
        apiFetch<LaunchGoodFeaturedCampaign[]>('/v1/admin/launchgood/featured'),
      ])
      lgStatus = st.data
      lgFeatured = feat.data
    } catch (err) {
      lgError = err instanceof Error ? err.message : 'Failed to load LaunchGood admin status.'
    } finally {
      lgLoading = false
    }
  }

  async function searchLaunchGood(offset = 0) {
    lgSearching = true
    lgError = ''
    try {
      const sp = new URLSearchParams({ limit: '12', offset: String(offset) })
      if (lgQuery.trim()) sp.set('q', lgQuery.trim())
      if (lgCategory) sp.set('category', lgCategory)
      if (lgSort) sp.set('sort', lgSort)
      if (lgZakatOnly) sp.set('zakatVerified', 'true')
      const res = await apiFetch<{
        campaigns: LaunchGoodSearchCampaign[]
        meta: { limit: number; offset: number; hasMore: boolean; total?: number }
        rateLimit: LaunchGoodStatus['rateLimit']
      }>(`/v1/admin/launchgood/search?${sp.toString()}`)
      lgSearchResults = res.data.campaigns
      lgSearchMeta = res.data.meta
      if (lgStatus && res.data.rateLimit) {
        lgStatus = { ...lgStatus, rateLimit: res.data.rateLimit }
      }
    } catch (err) {
      lgError = err instanceof Error ? err.message : 'Could not search LaunchGood campaigns.'
    } finally {
      lgSearching = false
    }
  }

  async function featureLaunchGoodCampaign(camp: LaunchGoodSearchCampaign) {
    lgBusyId = camp.id
    lgError = ''
    statusMsg = ''
    try {
      await apiFetch('/v1/admin/launchgood/featured', {
        method: 'POST',
        body: JSON.stringify({
          externalId: camp.id,
          slug: camp.slug,
          url: camp.url,
          name: camp.name,
          tagline: camp.tagline,
          status: camp.status,
          categories: camp.categories,
          goal: camp.goal,
          raised: camp.raised,
          donationCount: camp.donationCount,
          fundedPercentage: camp.fundedPercentage,
          daysLeft: camp.daysLeft,
          zakatEligible: camp.zakatEligible,
          zakatVerified: camp.zakatVerified,
          country: camp.country,
          location: camp.location,
          imageUrl: camp.imageUrl,
          creatorName: camp.creatorName,
          organization: camp.organization,
        }),
      })
      lgSearchResults = lgSearchResults.map((c) => (c.id === camp.id ? { ...c, isFeatured: true } : c))
      statusMsg = `Featured "${camp.name}" on OMN and recorded in audit log.`
      await refreshLaunchGoodAdmin()
    } catch (err) {
      lgError = err instanceof Error ? err.message : 'Could not feature campaign.'
    } finally {
      lgBusyId = ''
    }
  }

  async function syncFeaturedCampaign(id: string) {
    lgBusyId = id
    lgError = ''
    statusMsg = ''
    try {
      await apiFetch(`/v1/admin/launchgood/featured/${id}/sync`, { method: 'POST' })
      statusMsg = 'Synced live LaunchGood campaign stats and recorded in audit log.'
      await refreshLaunchGoodAdmin()
    } catch (err) {
      lgError = err instanceof Error ? err.message : 'Could not sync campaign stats.'
    } finally {
      lgBusyId = ''
    }
  }

  async function removeFeaturedCampaign(id: string, externalId: string) {
    lgBusyId = id
    lgError = ''
    statusMsg = ''
    try {
      await apiFetch(`/v1/admin/launchgood/featured/${id}`, { method: 'DELETE' })
      lgSearchResults = lgSearchResults.map((c) => (c.id === externalId ? { ...c, isFeatured: false } : c))
      statusMsg = 'Removed LaunchGood campaign from OMN and recorded in audit log.'
      await refreshLaunchGoodAdmin()
    } catch (err) {
      lgError = err instanceof Error ? err.message : 'Could not remove featured campaign.'
    } finally {
      lgBusyId = ''
    }
  }

  function fillDemoAdmin() {
    if (!demoShortcuts) return
    email = demoShortcuts.admin.email
    password = demoShortcuts.admin.password
    mfaCode = demoShortcuts.admin.mfaCode
  }

  async function loginAdmin(e: SubmitEvent) {
    e.preventDefault()
    errorMsg = ''
    try {
      await apiFetch('/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, audience: 'admin' }),
      })
      resendAvailable = false
      await loadAdmin()
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Admin login failed.'
      resendAvailable = Boolean(err instanceof ApiRequestError && err.code === 'EMAIL_NOT_VERIFIED')
    }
  }

  async function resendVerification() {
    resendSubmitting = true
    errorMsg = ''
    try {
      await apiFetch('/v1/auth/resend-verification', { method: 'POST', body: JSON.stringify({ email }) })
      statusMsg = 'If this address is registered, a fresh verification link is on its way.'
      resendAvailable = false
    } catch (err) { errorMsg = err instanceof Error ? err.message : 'Could not resend verification.' }
    finally { resendSubmitting = false }
  }

  async function verifyMfa(e: SubmitEvent) {
    e.preventDefault()
    errorMsg = ''
    try {
      await apiFetch('/v1/auth/admin/mfa', {
        method: 'POST',
        body: JSON.stringify({ code: mfaCode }),
      })
      mfaCode = ''
      await loadAdmin()
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'MFA verification failed.'
    }
  }

  async function signOutAdmin() {
    closePreview()
    await apiFetch('/v1/auth/logout?audience=admin', { method: 'POST' })
    adminUser = null
    overview = null
    lgStatus = null
    lgFeatured = []
    lgSearchResults = []
  }

  async function previewDocument(doc: { id: string; fileName: string; mimeType: string }, masjidId: string) {
    closePreview()
    const requestId = ++previewRequest
    previewName = doc.fileName
    previewMime = doc.mimeType
    previewLoading = true
    try {
      const blob = await apiBlob(`/v1/masjids/${masjidId}/documents/${doc.id}/file`)
      const nextUrl = URL.createObjectURL(blob)
      if (requestId === previewRequest) previewUrl = nextUrl
      else URL.revokeObjectURL(nextUrl)
    } catch (err) {
      if (requestId === previewRequest) previewError = err instanceof Error ? err.message : 'Could not load this protected document.'
    } finally {
      if (requestId === previewRequest) previewLoading = false
    }
  }

  function closePreview() {
    previewRequest += 1
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    previewUrl = ''
    previewName = ''
    previewMime = ''
    previewError = ''
    previewLoading = false
  }

  onDestroy(closePreview)

  async function decideCase(caseId: string, decision: 'approved' | 'rejected' | 'needs_info') {
    statusMsg = ''
    await apiFetch(`/v1/admin/cases/${caseId}/decision`, {
      method: 'POST',
      body: JSON.stringify({
        decision,
        callNotes: callNotesByCase[caseId] || undefined,
      }),
    })
    statusMsg = `Case marked ${decision} and recorded in audit log.`
    await loadAdmin()
  }

  async function decidePayment(pmId: string, decision: 'verified' | 'rejected') {
    statusMsg = ''
    await apiFetch(`/v1/admin/payment-methods/${pmId}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    })
    statusMsg = `Payment method ${decision} and recorded in audit log.`
    await loadAdmin()
  }

  async function resolveReport(reportId: string, status: 'resolved' | 'dismissed') {
    statusMsg = ''
    await apiFetch(`/v1/admin/reports/${reportId}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    })
    statusMsg = `Report ${status} and recorded in audit log.`
    await loadAdmin()
  }

  async function toggleSuspend(masjidId: string, suspend: boolean) {
    statusMsg = ''
    await apiFetch(`/v1/admin/masjids/${masjidId}/suspend`, {
      method: 'POST',
      body: JSON.stringify({ suspend }),
    })
    statusMsg = suspend ? 'Masjid suspended.' : 'Masjid restored.'
    await loadAdmin()
  }

  onMount(loadAdmin)
</script>

<div class="container-dense admin-workspace">
  <div class="admin-head" class:admin-auth-head={!adminUser || !adminUser.mfaVerified}>
    <div>
      <a href="/" class="admin-identity" aria-label="Open the public Open Masjid Network site"><OmnLogo size={34} /><span><small>OPEN MASJID NETWORK</small><strong>STAFF OPERATIONS</strong></span></a>
      {#if adminUser}
        <h1>OMN staff admin console</h1>
        <p class="muted" style="font-size: 14px; margin-top: 4px;">
          Separate admin session with MFA. Every decision is recorded.
        </p>
      {/if}
    </div>
    {#if adminUser}
      <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
        <span class="badge badge-verified">Admin MFA active</span>
        <span class="muted" style="font-size: 14px;">{adminUser.email}</span>
        <button type="button" class="btn btn-sm btn-pill" onclick={signOutAdmin}>Sign out</button>
      </div>
    {/if}
  </div>

  {#if loading}
    <p class="muted" style="margin-top: 24px;">Checking admin session...</p>
  {:else if !adminUser}
    <section class="admin-auth-stage" aria-labelledby="admin-login-title">
      <div class="panel admin-auth-card">
        <div class="admin-auth-copy">
          <span class="admin-auth-kicker">SECURE STAFF ACCESS</span>
          <h2 id="admin-login-title">Staff sign in</h2>
          <p>Use your staff account, then verify with your authenticator.</p>
        </div>
        {#if demoShortcuts}
          <div class="admin-auth-demo">
            <div>
              <strong>Demo admin</strong>
              <small>{demoShortcuts.admin.email} · MFA is filled too</small>
            </div>
            <button type="button" class="btn btn-sm btn-pill" onclick={fillDemoAdmin}>Fill admin login</button>
          </div>
        {/if}
        {#if errorMsg}<div class="notice" role="alert" data-testid="admin-auth-error"><span>{errorMsg}</span></div>{/if}
        {#if statusMsg}<div class="notice notice-pine" role="status" data-testid="admin-auth-status">{statusMsg}</div>{/if}
        <form onsubmit={loginAdmin} class="admin-auth-form">
          <div class="field">
            <label class="label" for="adm-email">Staff email</label>
            <input id="adm-email" data-testid="admin-email" class="input" type="email" bind:value={email} autocomplete="username" required />
          </div>
          <div class="field">
            <label class="label" for="adm-pass">Password</label>
            <div class="password-control"><input id="adm-pass" data-testid="admin-password" class="input" type={showAdminPassword ? 'text' : 'password'} bind:value={password} autocomplete="current-password" required /><button type="button" class="password-toggle" data-testid="admin-password-toggle" aria-label={showAdminPassword ? 'Hide password' : 'Show password'} aria-pressed={showAdminPassword} onclick={() => (showAdminPassword = !showAdminPassword)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="3" />{#if showAdminPassword}<path d="m4 4 16 16" />{/if}</svg></button></div>
          </div>
          <a class="admin-recovery" data-testid="admin-forgot-password" href="/forgot-password">Forgot password?</a>
          <button type="submit" data-testid="admin-login-submit" class="btn btn-primary btn-pill">Continue to MFA</button>
          {#if resendAvailable}<button type="button" class="btn btn-pill" data-testid="admin-resend-verification" onclick={resendVerification} disabled={resendSubmitting}>{resendSubmitting ? 'Sending…' : 'Resend verification email'}</button>{/if}
        </form>
      </div>
    </section>
  {:else if !adminUser.mfaVerified}
    <section class="admin-auth-stage" aria-labelledby="admin-mfa-title">
      <div class="panel admin-auth-card">
        <div class="admin-auth-copy">
          <span class="admin-auth-kicker">SECOND STEP</span>
          <h2 id="admin-mfa-title">Multi-factor verification</h2>
          {#if demoShortcuts}
            <p>Enter the 6-digit code. The demo login shortcut has already filled it.</p>
          {:else}
            <p>Enter your 6-digit staff authenticator code.</p>
          {/if}
        </div>
        {#if errorMsg}
          <div class="notice" role="alert"><strong>!</strong><span>{errorMsg}</span></div>
        {/if}
        <form onsubmit={verifyMfa} class="admin-auth-form">
          <div class="field">
            <label class="label" for="mfa-input">6-digit code</label>
            <input id="mfa-input" class="input num" bind:value={mfaCode} autocomplete="one-time-code" inputmode="numeric" placeholder="••••••" required />
          </div>
          <div class="admin-auth-actions">
            <button type="submit" class="btn btn-primary btn-pill">Verify MFA</button>
          </div>
        </form>
      </div>
    </section>
  {:else if overview}
    {#if statusMsg}
      <div class="notice notice-pine" style="margin-top: 14px;"><span>{statusMsg}</span></div>
    {/if}

    <div class="admin-console-grid" data-testid="admin-console-layout">
    <aside class="admin-rail" aria-label="Staff operations navigation">
      <div class="admin-rail-intro">
        <span class="rail-kicker">REVIEW DESK</span>
        <strong>Operational queues</strong>
        <span>Pending work is surfaced beside each queue.</span>
      </div>
    <nav class="admin-nav-shell" aria-label="Admin console sections">
    <div class="tab-bar admin-nav">
      <button type="button" aria-current={tab === 'cases' ? 'page' : undefined} data-testid="admin-nav-cases" class="btn btn-sm btn-pill" class:btn-primary={tab === 'cases'} onclick={() => (tab = 'cases')}>
        Verification queue ({overview.cases.filter((c: any) => c.status === 'submitted' || c.status === 'in_review').length} pending)
      </button>
      <button type="button" aria-current={tab === 'payments' ? 'page' : undefined} data-testid="admin-nav-payments" class="btn btn-sm btn-pill" class:btn-primary={tab === 'payments'} onclick={() => (tab = 'payments')}>
        Payment reviews ({overview.paymentReviews.filter((p: any) => p.status === 'pending').length} pending)
      </button>
      <button type="button" aria-current={tab === 'reports' ? 'page' : undefined} data-testid="admin-nav-reports" class="btn btn-sm btn-pill" class:btn-primary={tab === 'reports'} onclick={() => (tab = 'reports')}>
        Reports ({overview.reports.filter((r: any) => r.status === 'open').length} open)
      </button>
      <button type="button" aria-current={tab === 'masjids' ? 'page' : undefined} data-testid="admin-nav-masjids" class="btn btn-sm btn-pill" class:btn-primary={tab === 'masjids'} onclick={() => (tab = 'masjids')}>
        Masjids ({overview.masjids.length})
      </button>
      <button
        type="button"
        aria-current={tab === 'launchgood' ? 'page' : undefined}
        class="btn btn-sm btn-pill"
        class:btn-primary={tab === 'launchgood'}
        data-testid="admin-tab-launchgood"
        onclick={() => {
          tab = 'launchgood'
          refreshLaunchGoodAdmin()
        }}
      >
        <LaunchGoodLogo
          width={82}
          compact
          tone={tab === 'launchgood' ? 'light' : 'default'}
        /> ({lgFeatured.length} featured)
      </button>
      <button type="button" aria-current={tab === 'audit' ? 'page' : undefined} data-testid="admin-nav-audit" class="btn btn-sm btn-pill" class:btn-primary={tab === 'audit'} onclick={() => (tab = 'audit')}>
        Audit log ({overview.auditLogs.length})
      </button>
    </div>
    </nav>
    <div class="admin-rail-note"><strong>Actions are audited</strong><span>Queue decisions and curation changes are recorded in the immutable audit history.</span></div>
    </aside>
    <section class="admin-queue-area" aria-label="Admin operations workspace">
      <header class="queue-heading">
        <div>
          <span class="rail-kicker">STAFF WORKSPACE / {tab === 'cases' ? 'VERIFICATION' : tab === 'payments' ? 'PAYMENTS' : tab === 'reports' ? 'REPORTS' : tab === 'masjids' ? 'MODERATION' : tab === 'launchgood' ? 'CURATION' : 'AUDIT HISTORY'}</span>
          <h2>{tab === 'cases' ? 'Verification queue' : tab === 'payments' ? 'Payment reviews' : tab === 'reports' ? 'Community reports' : tab === 'masjids' ? 'Masjid moderation' : tab === 'launchgood' ? 'LaunchGood curation' : 'Audit history'}</h2>
          <p>{tab === 'cases' ? 'Review masjid identity, protected documents, and call notes before recording a decision.' : tab === 'payments' ? 'Check payment instructions and verify or reject pending methods.' : tab === 'reports' ? 'Resolve or dismiss incoming community reports.' : tab === 'masjids' ? 'Review public masjid status and moderation actions.' : tab === 'launchgood' ? 'Curate public external campaigns for OMN.' : 'Immutable record of staff decisions and changes.'}</p>
        </div>
        {#if tab === 'cases'}
          <span class="queue-count">{overview.cases.filter((c: any) => c.status === 'submitted' || c.status === 'in_review').length}<small>pending</small></span>
        {:else if tab === 'payments'}
          <span class="queue-count">{overview.paymentReviews.filter((p: any) => p.status === 'pending').length}<small>pending</small></span>
        {:else if tab === 'reports'}
          <span class="queue-count">{overview.reports.filter((r: any) => r.status === 'open').length}<small>open</small></span>
        {/if}
      </header>

    {#if tab === 'cases'}
      <div class="table-card">
        <table class="omn-table admin-cases-table">
          <thead>
            <tr>
              <th>Masjid &amp; contact</th>
              <th>Private documents</th>
              <th>Call verification notes</th>
              <th>Status &amp; actions</th>
            </tr>
          </thead>
          {#each verificationGroups as group (group.key)}
            <tbody>
              <tr class="table-group-heading" data-testid="admin-case-group-{group.key}">
                <th scope="rowgroup" colspan="4">
                  <div><span>{group.label}</span><span class="table-group-count">{group.rows.length}</span></div>
                </th>
              </tr>
              {#each group.rows as vc (vc.id)}
                <tr data-testid="admin-case-{vc.id}">
                  <td>
                    <strong>{vc.masjid?.name}</strong>
                    <div class="muted">{vc.masjid?.city}, {vc.masjid?.address}</div>
                    <div class="num" style="margin-top: 4px;">
                      Phone: {vc.masjid?.phone || 'None'}, WhatsApp: {vc.masjid?.whatsapp || 'None'}
                    </div>
                  </td>
                  <td>
                    {#if vc.documents.length === 0}
                      <span class="muted">None (or deleted on reject)</span>
                    {:else}
                      {#each vc.documents as doc (doc.id)}
                        <div style="margin-bottom: 8px;" data-testid="review-document-{doc.id}">
                          <span class="badge">{doc.docType}</span>
                          <span style="margin-left: 4px;">{doc.fileName}</span>
                          <button type="button" class="btn btn-sm" style="margin-left: 6px;" data-testid="review-preview-{doc.id}" onclick={() => previewDocument(doc, vc.masjid.id)}>Preview</button>
                        </div>
                      {/each}
                    {/if}
                  </td>
                  <td style="min-width: 240px;">
                    <textarea
                      class="textarea"
                      style="min-height: 64px; font-size: 14px;"
                      bind:value={callNotesByCase[vc.id]}
                      placeholder="Record landline/committee call notes..."
                    ></textarea>
                  </td>
                  <td>
                    <div style="margin-bottom: 8px;">
                      <span class="badge" class:badge-verified={vc.status === 'approved'}>{vc.status}</span>
                    </div>
                    <div class="table-actions">
                      <button type="button" class="btn btn-primary btn-sm" data-testid="approve-case-{vc.id}" onclick={() => decideCase(vc.id, 'approved')}>
                        Approve
                      </button>
                      <button type="button" class="btn btn-sm" data-testid="request-info-case-{vc.id}" onclick={() => decideCase(vc.id, 'needs_info')}>
                        Request info
                      </button>
                      <button type="button" class="btn btn-sm" data-testid="reject-case-{vc.id}" onclick={() => decideCase(vc.id, 'rejected')}>
                        Reject
                      </button>
                    </div>
                  </td>
                </tr>
              {/each}
            </tbody>
          {/each}
        </table>
      </div>
      {#if previewLoading}
        <div class="panel reviewer-preview-state" aria-live="polite"><div class="preview-skeleton"></div><p class="muted">Loading protected document…</p></div>
      {:else if previewError}
        <div class="notice" role="alert" style="margin-top: 12px;"><span>{previewError}</span><button type="button" class="btn btn-sm" onclick={() => (previewError = '')}>Dismiss</button></div>
      {:else if previewUrl}
        <section class="panel reviewer-preview" data-testid="reviewer-document-preview" aria-label="Protected reviewer document preview">
          <div class="preview-head"><strong>{previewName}</strong><div><a class="btn btn-sm" href={previewUrl} download={previewName}>Download</a><button type="button" class="btn btn-sm" onclick={closePreview}>Close preview</button></div></div>
          {#if previewMime === 'application/pdf'}
            <iframe title="Protected PDF preview: {previewName}" src={previewUrl}></iframe>
          {:else if previewMime.startsWith('image/')}
            <img src={previewUrl} alt="Protected document: {previewName}" />
          {:else}
            <p class="muted">Preview is not available for this file type. Use Download.</p>
          {/if}
        </section>
      {/if}
    {:else if tab === 'payments'}
      <div class="table-card">
        <table class="omn-table admin-payment-reviews-table">
          <thead>
            <tr>
              <th>Masjid</th>
              <th>Method</th>
              <th>Account / UPI details</th>
              <th>Status</th>
              <th style="text-align: right;">Decision</th>
            </tr>
          </thead>
          {#each paymentReviewGroups as group (group.key)}
            <tbody>
              <tr class="table-group-heading" data-testid="admin-payment-group-{group.key}">
                <th scope="rowgroup" colspan="5">
                  <div><span>{group.label}</span><span class="table-group-count">{group.rows.length}</span></div>
                </th>
              </tr>
              {#each group.rows as pm (pm.id)}
                <tr data-testid="admin-payment-review-{pm.id}">
                  <td>
                    <strong>{pm.masjidName}</strong>
                    <div class="muted">{pm.masjidCity}</div>
                  </td>
                  <td>{pm.label} ({pm.type})</td>
                  <td class="num">
                    {pm.details.upiId || `${pm.details.bankName || ''} ${pm.details.accountNumber || ''} ${pm.details.ifsc || ''}`}
                  </td>
                  <td><span class="badge" class:badge-verified={pm.status === 'verified'}>{pm.status}</span></td>
                  <td>
                    {#if pm.status === 'pending'}
                      <div class="table-actions">
                        <button type="button" class="btn btn-primary btn-sm" data-testid="approve-payment-{pm.id}" onclick={() => decidePayment(pm.id, 'verified')}>
                          Approve
                        </button>
                        <button type="button" class="btn btn-sm" data-testid="reject-payment-{pm.id}" onclick={() => decidePayment(pm.id, 'rejected')}>
                          Reject
                        </button>
                      </div>
                    {:else}
                      <span class="muted">Reviewed</span>
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          {/each}
        </table>
      </div>
    {:else if tab === 'reports'}
      <div class="table-card">
        <table class="omn-table admin-reports-table">
          <thead>
            <tr>
              <th>Target</th>
              <th>Reporter</th>
              <th>Reason &amp; details</th>
              <th>Status</th>
              <th style="text-align: right;">Action</th>
            </tr>
          </thead>
          {#each reportGroups as group (group.key)}
            <tbody>
              <tr class="table-group-heading" data-testid="admin-report-group-{group.key}">
                <th scope="rowgroup" colspan="5">
                  <div><span>{group.label}</span><span class="table-group-count">{group.rows.length}</span></div>
                </th>
              </tr>
              {#each group.rows as rep (rep.id)}
                <tr data-testid="admin-report-{rep.id}">
                  <td>
                    <div class="admin-report-target">
                      <span class="badge">{rep.targetType === 'masjid' ? 'Masjid' : 'Event'}</span>
                      {#if rep.targetPath}
                        <a
                          class="admin-report-target-link"
                          href={rep.targetPath}
                          target="_blank"
                          rel="noreferrer"
                        >{rep.targetName}</a>
                      {:else}
                        <strong>{rep.targetName ?? 'Listing no longer available'}</strong>
                      {/if}
                      {#if rep.targetContext}
                        <span class="muted admin-report-target-context">{rep.targetContext}</span>
                      {/if}
                    </div>
                  </td>
                  <td>{rep.reporterName}</td>
                  <td>
                    <strong>{rep.reason}</strong>
                    {#if rep.details}<div class="muted">{rep.details}</div>{/if}
                  </td>
                  <td><span class="badge">{rep.status}</span></td>
                  <td>
                    {#if rep.status === 'open'}
                      <div class="table-actions">
                        <button type="button" class="btn btn-primary btn-sm" data-testid="resolve-report-{rep.id}" onclick={() => resolveReport(rep.id, 'resolved')}>
                          Resolve
                        </button>
                        <button type="button" class="btn btn-sm" data-testid="dismiss-report-{rep.id}" onclick={() => resolveReport(rep.id, 'dismissed')}>
                          Dismiss
                        </button>
                      </div>
                    {:else}
                      <span class="muted">Closed</span>
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          {/each}
        </table>
      </div>
    {:else if tab === 'masjids'}
      <div class="table-card">
        <table class="omn-table admin-masjids-table">
          <thead>
            <tr>
              <th>Masjid</th>
              <th>City</th>
              <th>Status</th>
              <th style="text-align: right;">Moderation</th>
            </tr>
          </thead>
          {#each masjidGroups as group (group.key)}
            <tbody>
              <tr class="table-group-heading" data-testid="admin-masjid-group-{group.key}">
                <th scope="rowgroup" colspan="4">
                  <div><span>{group.label}</span><span class="table-group-count">{group.rows.length}</span></div>
                </th>
              </tr>
              {#each group.rows as m (m.id)}
                <tr data-testid="admin-masjid-{m.id}">
                  <td><a href="/masjid/{m.slug}">{m.name}</a></td>
                  <td>{m.city}</td>
                  <td><span class="badge" class:badge-verified={m.status === 'verified'}>{m.status}</span></td>
                  <td>
                    {#if m.status === 'suspended'}
                      <button type="button" class="btn btn-primary btn-sm" data-testid="restore-masjid-{m.id}" onclick={() => toggleSuspend(m.id, false)}>
                        Restore
                      </button>
                    {:else}
                      <button type="button" class="btn btn-sm" data-testid="suspend-masjid-{m.id}" onclick={() => toggleSuspend(m.id, true)}>
                        Suspend
                      </button>
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          {/each}
        </table>
      </div>
    {:else if tab === 'launchgood'}
      <div class="lg-admin-stack" data-testid="admin-launchgood-panel">
        <!-- Connection Status -->
        <section class="panel">
          <div class="lg-status-head">
            <div>
              <h2 class="lg-brand-heading"><LaunchGoodLogo width={148} officialLink /> read-only connector</h2>
              <p class="muted" style="font-size: 14px; margin-top: 4px;">
                Staff-only curation of public LaunchGood campaigns. OMN never creates or modifies LaunchGood campaigns, and masjid volunteers cannot access this integration.
              </p>
            </div>
            <button type="button" class="btn btn-sm btn-pill" onclick={refreshLaunchGoodAdmin} disabled={lgLoading}>
              {lgLoading ? 'Refreshing…' : 'Refresh status'}
            </button>
          </div>

          {#if lgStatus}
            <div class="lg-status-grid">
              <div class="status-cell">
                <span class="muted">Connection</span>
                <div>
                  {#if lgStatus.configured}
                    <span class="badge badge-verified">Credentials configured</span>
                  {:else}
                    <span class="badge">Not configured</span>
                  {/if}
                </div>
              </div>
              <div class="status-cell">
                <span class="muted">Read-only scopes</span>
                <div class="num">{lgStatus.scopes.join(', ')}</div>
              </div>
              <div class="status-cell">
                <span class="muted">OAuth token cache</span>
                <div class="num">
                  {lgStatus.tokenCached && lgStatus.tokenExpiresAt
                    ? `Active until ${new Date(lgStatus.tokenExpiresAt).toLocaleTimeString()}`
                    : 'Idle (fetches on demand)'}
                </div>
              </div>
              <div class="status-cell">
                <span class="muted">Hourly rate limit</span>
                <div class="num">
                  {#if lgStatus.rateLimit && lgStatus.rateLimit.remaining !== null}
                    {lgStatus.rateLimit.remaining} / {lgStatus.rateLimit.limit ?? '?'} remaining
                  {:else}
                    No upstream calls yet
                  {/if}
                </div>
              </div>
            </div>

            {#if !lgStatus.configured}
              <div class="notice" style="margin-top: 14px;">
                <strong>Setup needed:</strong>
                <span>
                  Set <code>LAUNCHGOOD_CLIENT_ID</code> and <code>LAUNCHGOOD_CLIENT_SECRET</code> in Replit Secrets (or your server environment variables on your own host), then restart the API server. Never commit credentials or expose them in browser code.
                </span>
              </div>
            {/if}
          {/if}
        </section>

        {#if lgError}
          <div class="notice" role="alert">
            <strong>!</strong>
            <span>{lgError}</span>
          </div>
        {/if}

        <!-- Search Public LaunchGood Campaigns -->
        <section class="panel">
          <h3 style="margin-bottom: 12px;">Search public LaunchGood campaigns</h3>
          <form
            class="lg-search-form"
            onsubmit={(e) => {
              e.preventDefault()
              searchLaunchGood(0)
            }}
          >
            <input
              class="input"
              style="flex: 1; min-width: 220px;"
              type="search"
              bind:value={lgQuery}
              placeholder="Search LaunchGood campaigns (e.g. masjid, iftar, water)..."
            />
            <select class="select" style="width: 190px;" bind:value={lgCategory} aria-label="Category">
              {#each lgCategories as cat}
                <option value={cat.value}>{cat.label}</option>
              {/each}
            </select>
            <select class="select" style="width: 170px;" bind:value={lgSort} aria-label="Sort order">
              <option value="">Sort: Relevance</option>
              <option value="almost_funded">Almost funded</option>
              <option value="newest">Newest</option>
              <option value="needs_love">Needs love</option>
              <option value="ending_soon">Ending soon</option>
            </select>
            <label class="check-inline">
              <input type="checkbox" bind:checked={lgZakatOnly} />
              <span>Zakat verified</span>
            </label>
            <button type="submit" class="btn btn-primary btn-sm btn-pill" disabled={lgSearching || !lgStatus?.configured}>
              {lgSearching ? 'Searching…' : 'Search LaunchGood'}
            </button>
          </form>

          {#if lgSearchResults.length > 0}
            <div class="table-card" style="margin-top: 16px;">
              <table class="omn-table">
                <thead>
                  <tr>
                    <th>Campaign</th>
                    <th>Organization</th>
                    <th>Progress</th>
                    <th style="text-align: right;">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {#each lgSearchResults as camp (camp.id)}
                    <tr>
                      <td>
                        <a href={camp.url} target="_blank" rel="noopener noreferrer" style="font-weight: 600;">
                          {camp.name}
                        </a>
                        <div class="muted" style="font-size: 12px; margin-top: 4px;">
                          ID {camp.id}, {camp.status}{#if camp.zakatVerified}, Zakat verified{/if}
                        </div>
                      </td>
                      <td>
                        <div>{camp.organization?.name || camp.creatorName || 'None'}</div>
                        {#if camp.location}
                          <div class="muted" style="font-size: 12px;">{camp.location}</div>
                        {/if}
                      </td>
                      <td class="num">
                        <div>
                          <strong>{formatMoney(camp.raised.amountMinor, camp.raised.currency)}</strong>
                          {#if camp.goal}
                            <span class="muted"> / {formatMoney(camp.goal.amountMinor, camp.goal.currency)}</span>
                          {/if}
                        </div>
                        <div class="muted" style="font-size: 12px;">
                          {camp.fundedPercentage}%, {camp.donationCount.toLocaleString()} donors
                        </div>
                      </td>
                      <td style="text-align: right;">
                        {#if camp.isFeatured}
                          <span class="badge badge-verified">Featured</span>
                        {:else}
                          <button
                            type="button"
                            class="btn btn-primary btn-sm btn-pill"
                            disabled={lgBusyId === camp.id}
                            onclick={() => featureLaunchGoodCampaign(camp)}
                          >
                            {lgBusyId === camp.id ? 'Saving…' : 'Feature on OMN'}
                          </button>
                        {/if}
                      </td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>

            {#if lgSearchMeta}
              <div class="lg-pager">
                <span class="muted num" style="font-size: 13px;">
                  Showing offset {lgSearchMeta.offset} (page size {lgSearchMeta.limit})
                </span>
                <div style="display: flex; gap: 8px;">
                  <button
                    type="button"
                    class="btn btn-sm btn-pill"
                    disabled={lgSearching || lgSearchMeta.offset === 0}
                    onclick={() => searchLaunchGood(Math.max(0, (lgSearchMeta?.offset ?? 0) - (lgSearchMeta?.limit ?? 12)))}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    class="btn btn-sm btn-pill"
                    disabled={lgSearching || !lgSearchMeta.hasMore}
                    onclick={() => searchLaunchGood((lgSearchMeta?.offset ?? 0) + (lgSearchMeta?.limit ?? 12))}
                  >
                    Next page
                  </button>
                </div>
              </div>
            {/if}
          {/if}
        </section>

        <!-- Featured Campaigns Currently Shown on OMN -->
        <section class="panel">
          <h3 style="margin-bottom: 12px;">Featured on OMN ({lgFeatured.length})</h3>
          {#if lgFeatured.length === 0}
            <p class="muted">No LaunchGood campaigns are featured yet. Use the search box above to curate public campaigns.</p>
          {:else}
            <div class="table-card">
              <table class="omn-table">
                <thead>
                  <tr>
                    <th>Campaign</th>
                    <th>Raised / Goal</th>
                    <th>Last synced</th>
                    <th style="text-align: right;">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {#each lgFeatured as camp (camp.id)}
                    <tr>
                      <td>
                        <a href={camp.url} target="_blank" rel="noopener noreferrer" style="font-weight: 600;">
                          {camp.name} &#8599;
                        </a>
                        <div class="muted" style="font-size: 12px;">
                          {camp.organization?.name || camp.creatorName || 'LaunchGood'} · ID {camp.externalId}
                        </div>
                      </td>
                      <td class="num">
                        <strong>{formatMoney(camp.raised.amountMinor, camp.raised.currency)}</strong>
                        {#if camp.goal}
                          <span class="muted"> / {formatMoney(camp.goal.amountMinor, camp.goal.currency)}</span>
                        {/if}
                        <div class="muted" style="font-size: 12px;">{camp.donationCount.toLocaleString()} donors</div>
                      </td>
                      <td class="num muted" style="font-size: 13px;">
                        {new Date(camp.lastSyncedAt).toLocaleString()}
                      </td>
                      <td style="text-align: right;">
                        <div style="display: inline-flex; gap: 6px;">
                          <button
                            type="button"
                            class="btn btn-sm btn-pill"
                            disabled={lgBusyId === camp.id || !lgStatus?.configured}
                            onclick={() => syncFeaturedCampaign(camp.id)}
                          >
                            Sync live
                          </button>
                          <button
                            type="button"
                            class="btn btn-sm btn-pill"
                            disabled={lgBusyId === camp.id}
                            onclick={() => removeFeaturedCampaign(camp.id, camp.externalId)}
                          >
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}
        </section>
      </div>
    {:else if tab === 'audit'}
      <div class="table-card">
        <table class="omn-table admin-audit-table">
          <thead>
            <tr>
              <th>Timestamp (UTC)</th>
              <th>Actor</th>
              <th>Action</th>
              <th>Entity</th>
              <th>Change</th>
            </tr>
          </thead>
          {#each auditGroups as group (group.key)}
            <tbody>
              <tr class="table-group-heading" data-testid="admin-audit-group-{group.key}">
                <th scope="rowgroup" colspan="5">
                  <div><span>{group.label}</span><span class="table-group-count">{group.rows.length}</span></div>
                </th>
              </tr>
              {#each group.rows as log (log.id)}
                <tr data-testid="admin-audit-record-{log.id}">
                  <td class="num muted">{new Date(log.createdAt).toISOString().replace('T', ' ').slice(0, 19)}</td>
                  <td>{log.actorEmail}</td>
                  <td><strong>{log.action}</strong></td>
                  <td>{log.entityType}</td>
                  <td class="muted">
                    <details class="audit-change" data-testid="admin-audit-change-{log.id}">
                      <summary>View change</summary>
                      <pre>{JSON.stringify(log.afterJson, null, 2)}</pre>
                    </details>
                  </td>
                </tr>
              {/each}
            </tbody>
          {/each}
        </table>
      </div>
    {/if}
    </section>
    </div>
  {/if}
</div>

<style>
  .admin-workspace { max-width:1600px; padding-top:32px; padding-bottom:80px; color:var(--color-ink-2); }
  .admin-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-md);
    flex-wrap: wrap;
    padding:24px 28px; border:1px solid var(--color-lime-line); border-radius:20px;
    background:linear-gradient(120deg,var(--color-lime-soft) 0%,#e7f0d8 62%,var(--color-paper) 100%);
    color:var(--color-forest);
    box-shadow:var(--shadow-md);
  }
  .admin-identity { display:flex; align-items:center; gap:11px; color:var(--color-forest); text-decoration:none; }
  .admin-identity:hover { color:var(--color-accent); text-decoration:none; }
  .admin-identity span { display:grid; gap:2px; }
  .admin-identity small { font-size:9px; font-weight:800; letter-spacing:.16em; }
  .admin-identity strong { font-size:11px; letter-spacing:.12em; }
  .admin-head h1 { margin-top:14px; font-size:clamp(1.8rem,3vw,2.5rem); letter-spacing:-.04em; color:var(--color-forest); }
  .admin-head :global(.muted) { color:var(--color-muted); }
  .admin-head :global(.badge-verified) { background:var(--color-lime); color:var(--color-lime-ink); border-color:var(--color-lime-line); }
  .admin-head.admin-auth-head { justify-content:center; text-align:center; }
  .admin-head.admin-auth-head > div:first-child { display:grid; justify-items:center; }
  .admin-head.admin-auth-head .admin-identity { justify-content:center; }
  .admin-head.admin-auth-head h1 { margin-top:12px; }
  .admin-auth-stage { display:grid; place-items:center; margin-top:clamp(24px,4vw,48px); }
  .admin-auth-card { width:min(100%,540px); display:grid; gap:18px; padding:clamp(20px,4vw,34px); border:1px solid var(--color-lime-line); border-radius:24px; background:linear-gradient(155deg,var(--color-surface),#fbfdf8); box-shadow:var(--shadow-md); }
  .admin-auth-copy { display:grid; gap:7px; }
  .admin-auth-kicker { color:var(--color-accent); font-size:10px; font-weight:800; letter-spacing:.14em; }
  .admin-auth-copy h2 { color:var(--color-forest); font-size:clamp(1.45rem,3vw,1.8rem); letter-spacing:-.035em; }
  .admin-auth-copy p { color:var(--color-muted); font-size:14px; line-height:1.55; }
   .admin-auth-demo { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:12px; border:1px solid var(--color-lime-line); border-radius:13px; background:var(--color-lime-soft); }
   .admin-auth-demo > div { display:grid; gap:3px; min-width:0; }
   .admin-auth-demo strong { color:var(--color-forest); font-size:13px; }
   .admin-auth-demo small { color:var(--color-muted); font-size:12px; overflow-wrap:anywhere; }
  .admin-auth-form { display:grid; gap:14px; }
  .password-control { position:relative; }
  .password-control .input { padding-right:68px; }
  .password-toggle { position:absolute; right:8px; top:6px; min-height:34px; padding:0 10px; border:0; border-radius:8px; background:transparent; color:var(--color-accent); font-weight:700; cursor:pointer; }
  .admin-auth-form .input { width:100%; min-height:46px; }
  .admin-recovery { justify-self:end; color:var(--color-accent); font-size:13px; font-weight:700; text-decoration:none; }
  .admin-recovery:hover { text-decoration:underline; }
  .admin-auth-form > .btn { width:100%; min-height:48px; }
  .admin-auth-actions { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
  .admin-console-grid { display:grid; grid-template-columns:minmax(235px,280px) minmax(0,1fr); gap:22px; align-items:start; margin-top:20px; min-width:0; }
  .admin-rail {
    position:sticky; top:16px; padding:16px; border:1px solid var(--color-rule); border-radius:15px;
    background:var(--color-surface); box-shadow:var(--shadow-sm);
  }
  .admin-rail-intro { display:grid; gap:5px; padding:3px 7px 15px; border-bottom:1px solid var(--color-rule); }
  .admin-rail-intro strong { color:var(--color-forest); font-size:16px; }
  .admin-rail-intro > span:last-child { color:var(--color-muted); font-size:12px; line-height:1.5; }
  .rail-kicker { color:var(--color-subtle); font-size:10px; font-weight:800; letter-spacing:.15em; }
  .admin-rail .tab-bar {
    display:flex; flex-direction:column; align-items:stretch; gap:4px; margin:13px 0; padding:0;
    overflow:visible; border:0; border-radius:0; background:transparent;
  }
  .admin-rail .tab-bar .btn {
    display:flex; width:100%; min-height:46px; justify-content:flex-start; text-align:left;
    white-space:normal; line-height:1.35; padding:10px 12px; border-color:transparent;
    border-radius:8px; background:transparent; color:var(--color-ink-2); box-shadow:none;
  }
  .admin-rail .tab-bar .btn:hover:not(:disabled) { background:var(--color-lime-soft); border-color:var(--color-lime-line); }
  .admin-rail .tab-bar .btn-primary { color:var(--color-lime); background:var(--color-forest); border-color:var(--color-forest); }
  .admin-rail .tab-bar .btn-primary:hover:not(:disabled) { color:var(--color-lime); background:var(--color-forest-2); }
  .admin-rail-note { display:grid; gap:4px; padding:12px; border-radius:9px; background:var(--color-lime-soft); color:var(--color-muted); font-size:12px; line-height:1.45; }
  .admin-rail-note strong { color:var(--color-forest); }
  .admin-rail, .admin-queue-area { min-width:0; }
  .queue-heading {
    display:flex; align-items:center; justify-content:space-between; gap:18px; margin:0 0 16px;
    padding:18px 20px; border:1px solid var(--color-lime-line); border-radius:13px;
    background:linear-gradient(120deg,var(--color-paper),var(--color-lime-soft));
    flex-wrap:wrap;
  }
  .queue-heading > div { min-width:0; flex:1 1 240px; }
  .queue-heading h2 { margin:5px 0; color:var(--color-forest); font-size:clamp(1.35rem,2vw,1.75rem); letter-spacing:-.03em; overflow-wrap:anywhere; }
  .queue-heading p { max-width:70ch; color:var(--color-muted); font-size:13px; line-height:1.5; }
  .queue-count { display:grid; min-width:66px; text-align:center; color:var(--color-forest); font-size:23px; font-weight:750; }
  .queue-count small { color:var(--color-subtle); font-size:10px; font-weight:700; letter-spacing:.11em; text-transform:uppercase; }


  .table-card {
    border:1px solid var(--color-rule);
    border-radius:13px;
    overflow-x: auto;
    background: var(--color-surface);
    box-shadow:var(--shadow-sm);
  }
  .admin-workspace :global(.omn-table) { font-size:13px; }
  .admin-workspace :global(.omn-table th),
  .admin-workspace :global(.omn-table td) { padding:9px 10px; }
  .admin-workspace :global(.omn-table td) { overflow-wrap:anywhere; }
  .admin-workspace :global(.omn-table .num) { white-space:nowrap; }
  .admin-workspace :global(.admin-cases-table) { min-width:1080px; }
  .admin-workspace :global(.admin-payment-reviews-table) { min-width:820px; }
  .admin-workspace :global(.admin-reports-table) { min-width:900px; }
  .admin-report-target { display:flex; flex-direction:column; align-items:flex-start; gap:5px; min-width:170px; max-width:260px; }
  .admin-report-target-link { font-weight:700; color:var(--color-forest); text-decoration:underline; text-underline-offset:2px; overflow-wrap:anywhere; }
  .admin-report-target-context { font-size:11px; line-height:1.35; overflow-wrap:anywhere; }
  .admin-workspace :global(.admin-masjids-table) { min-width:620px; }
  .admin-workspace :global(.admin-audit-table) { min-width:900px; }
  .admin-workspace :global(.table-actions) { display:flex; align-items:center; justify-content:flex-start; flex-wrap:wrap; gap:6px; }
  .admin-workspace :global(.table-actions .btn) { white-space:normal; }
  .audit-change summary { color:var(--color-forest); cursor:pointer; font-weight:650; text-decoration:underline; text-underline-offset:2px; }
  .audit-change pre { max-width:380px; max-height:240px; overflow:auto; margin:8px 0 0; padding:10px; border-radius:8px; background:var(--color-paper-2); color:var(--color-ink-2); font-size:11px; white-space:pre-wrap; overflow-wrap:anywhere; }
  .admin-workspace :global(.panel) { border-color:var(--color-rule); border-radius:13px; box-shadow:var(--shadow-sm); }
  .admin-workspace :global(.omn-table th) { background:var(--color-lime-soft); color:var(--color-forest); }
  .admin-workspace :global(.omn-table tbody tr:hover) { background:var(--color-paper-2); }
  .admin-workspace :global(.badge-verified) { background:var(--color-lime-soft); color:var(--color-forest); border-color:var(--color-lime-line); }
  .admin-workspace :global(.btn-primary) { background:var(--color-forest); border-color:var(--color-forest); }
  .admin-workspace :global(.btn-primary:hover:not(:disabled)) { background:var(--color-forest-2); border-color:var(--color-forest-2); color:var(--color-lime); }
  .admin-workspace :global(.input:focus), .admin-workspace :global(.select:focus), .admin-workspace :global(.textarea:focus) { outline:3px solid rgba(185,206,140,.48); border-color:var(--color-forest-3); }
  .admin-workspace :global(.notice-pine) { background:var(--color-lime-soft); border-color:var(--color-lime-line); }
  .admin-workspace :global(.preview-skeleton) { background:linear-gradient(90deg,var(--color-paper-2),var(--color-surface),var(--color-paper-2)); }
  .admin-workspace :global(.status-cell) { min-width:0; overflow-wrap:anywhere; }
  .admin-workspace :global(.status-cell > div) { min-width:0; overflow-wrap:anywhere; word-break:break-word; }
  .admin-workspace :global(.status-cell .badge) { max-width:100%; white-space:normal; overflow-wrap:anywhere; }

  .lg-admin-stack {
    display: flex;
    flex-direction: column;
    gap: var(--space-md);
  }

  .lg-brand-heading {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    color: var(--color-forest);
  }

  .lg-status-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-md);
    flex-wrap: wrap;
  }

  .lg-status-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-md);
    margin-top: var(--space-md);
    padding-top: var(--space-md);
    border-top: var(--rule-hair) solid var(--color-rule);
  }

  .status-cell {
    display: flex;
    flex-direction: column;
    gap: var(--space-xs);
    font-size: var(--text-xs);
  }

  .lg-search-form {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    flex-wrap: wrap;
  }

  .check-inline {
    display: inline-flex;
    align-items: center;
    gap: var(--space-xs);
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .lg-pager {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-sm);
    margin-top: var(--space-sm);
    flex-wrap: wrap;
  }

  .reviewer-preview { margin-top: var(--space-md); }
  .preview-head, .preview-head > div { display: flex; align-items: center; justify-content: space-between; gap: var(--space-xs); flex-wrap: wrap; }
  .reviewer-preview iframe { display: block; width: 100%; height: 620px; margin-top: var(--space-md); border: var(--rule-hair) solid var(--color-rule); border-radius: var(--radius-sm); }
  .reviewer-preview img { display: block; max-width: 100%; max-height: 620px; margin: var(--space-md) auto 0; object-fit: contain; }
  .preview-skeleton { height: 170px; background: var(--color-paper-2); border-radius: var(--radius-sm); margin-bottom: var(--space-sm); }

  @media (max-width: 1100px) {
    .admin-console-grid { grid-template-columns:minmax(0,1fr); gap:14px; }
    .admin-rail { position:static; }
    .admin-rail .tab-bar { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); }
    .lg-status-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .admin-workspace :global(.table-card .omn-table th:last-child),
    .admin-workspace :global(.table-card .omn-table td:last-child) {
      position:sticky;
      right:0;
      z-index:1;
    }
    .admin-workspace :global(.table-card .omn-table th:last-child) {
      z-index:2;
      background:var(--color-lime-soft);
    }
    .admin-workspace :global(.table-card .omn-table td:last-child) { background:var(--color-surface); }
    .admin-workspace :global(.table-card .omn-table tbody tr:hover td:last-child) { background:var(--color-paper-2); }
    .admin-workspace :global(.table-card .omn-table .table-group-heading th) { position:static; z-index:auto; }
  }
  @media (max-width:720px) {
    .admin-workspace { padding:16px 16px 56px; }
    .admin-head { padding:18px; }
    .admin-auth-stage { margin-top:20px; }
    .admin-auth-card { padding:20px; border-radius:20px; }
    .admin-auth-actions > .btn { flex:1 1 150px; }
    .admin-auth-demo { align-items:stretch; flex-direction:column; }
    .admin-auth-demo .btn { width:100%; }
    .admin-console-grid { grid-template-columns:minmax(0,1fr); gap:14px; }
    .admin-rail { position:static; padding:12px; }
    .admin-rail .tab-bar { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); margin:12px 0 0; }
    .admin-rail .tab-bar .btn { min-height:48px; padding:9px; font-size:12px; }
    .lg-status-grid { grid-template-columns:minmax(0,1fr); }
    .admin-workspace :global(.btn) { max-width:100%; white-space:normal; overflow-wrap:anywhere; }
    .queue-heading { padding:15px; }
    .table-card { border-radius:10px; }
  }
  .admin-workspace :global(#mfa-input) { letter-spacing:.22em; font-weight:700; }
  .admin-workspace :global(button:focus-visible), .admin-workspace :global(a:focus-visible) {
    outline:3px solid #a4bcae; outline-offset:2px;
  }
</style>
