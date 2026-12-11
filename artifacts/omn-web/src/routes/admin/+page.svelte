<script lang="ts">
  import { onMount } from 'svelte'
  import { apiFetch } from '$lib/api'

  let adminUser = $state<{ email: string; name: string; mfaVerified: boolean } | null>(null)
  let email = $state('')
  let password = $state('')
  let mfaCode = $state('')
  let errorMsg = $state('')
  let statusMsg = $state('')
  let loading = $state(true)

  let tab = $state<'cases' | 'payments' | 'reports' | 'masjids' | 'audit'>('cases')
  let overview = $state<any>(null)
  let callNotesByCase = $state<Record<string, string>>({})

  async function loadAdmin() {
    loading = true
    try {
      const me = await apiFetch<{ user: { email: string; name: string; mfaVerified: boolean } | null }>(
        '/v1/auth/me?audience=admin',
      )
      adminUser = me.data.user
      if (adminUser && adminUser.mfaVerified) {
        const ov = await apiFetch<any>('/v1/admin/overview')
        overview = ov.data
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

  function fillDemoAdmin() {
    email = 'admin@openmasjid.org'
    password = 'OmnAdmin2026!'
  }

  async function loginAdmin(e: SubmitEvent) {
    e.preventDefault()
    errorMsg = ''
    try {
      await apiFetch('/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, audience: 'admin' }),
      })
      await loadAdmin()
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Admin login failed.'
    }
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
    await apiFetch('/v1/auth/logout?audience=admin', { method: 'POST' })
    adminUser = null
    overview = null
  }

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

<div class="container-dense" style="padding-top: 24px;">
  <div style="display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap;">
    <div>
      <h1>OMN staff admin console</h1>
      <p class="muted" style="font-size: 14px; margin-top: 4px;">
        Separate admin token audience with MFA. Every decision writes an immutable audit log entry.
      </p>
    </div>
    {#if adminUser}
      <div style="display: flex; align-items: center; gap: 10px;">
        <span class="badge badge-verified">Admin MFA active</span>
        <span class="muted" style="font-size: 14px;">{adminUser.email}</span>
        <button type="button" class="btn btn-sm" onclick={signOutAdmin}>Sign out</button>
      </div>
    {/if}
  </div>

  {#if loading}
    <p class="muted" style="margin-top: 24px;">Checking admin session...</p>
  {:else if !adminUser}
    <div class="panel" style="max-width: 440px; margin-top: 24px;">
      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px;">
        <h3>Staff sign in</h3>
        <button type="button" class="btn btn-sm" onclick={fillDemoAdmin}>Fill demo admin</button>
      </div>
      {#if errorMsg}
        <div class="notice" style="margin-bottom: 14px;"><strong>[!]</strong><span>{errorMsg}</span></div>
      {/if}
      <form onsubmit={loginAdmin} style="display: flex; flex-direction: column; gap: 12px;">
        <div class="field">
          <label class="label" for="adm-email">Staff email</label>
          <input id="adm-email" class="input" type="email" bind:value={email} required />
        </div>
        <div class="field">
          <label class="label" for="adm-pass">Password</label>
          <input id="adm-pass" class="input" type="password" bind:value={password} required />
        </div>
        <button type="submit" class="btn btn-primary">Continue to MFA</button>
      </form>
    </div>
  {:else if !adminUser.mfaVerified}
    <div class="panel" style="max-width: 440px; margin-top: 24px;">
      <h3 style="margin-bottom: 8px;">Multi-factor verification</h3>
      <p class="muted" style="font-size: 14px; margin-bottom: 14px;">
        Enter your 6-digit staff authenticator code. (Demo code: <strong class="num">482910</strong>)
      </p>
      {#if errorMsg}
        <div class="notice" style="margin-bottom: 14px;"><strong>[!]</strong><span>{errorMsg}</span></div>
      {/if}
      <form onsubmit={verifyMfa} style="display: flex; flex-direction: column; gap: 12px;">
        <div class="field">
          <label class="label" for="mfa-input">6-digit code</label>
          <input id="mfa-input" class="input num" bind:value={mfaCode} placeholder="482910" required />
        </div>
        <div style="display: flex; gap: 8px;">
          <button type="submit" class="btn btn-primary">Verify MFA</button>
          <button type="button" class="btn" onclick={() => (mfaCode = '482910')}>Fill code</button>
        </div>
      </form>
    </div>
  {:else if overview}
    {#if statusMsg}
      <div class="notice notice-pine" style="margin-top: 14px;"><span>{statusMsg}</span></div>
    {/if}

    <div class="tab-bar">
      <button type="button" class="btn btn-sm" class:btn-primary={tab === 'cases'} onclick={() => (tab = 'cases')}>
        Verification queue ({overview.cases.filter((c: any) => c.status === 'submitted' || c.status === 'in_review').length} pending)
      </button>
      <button type="button" class="btn btn-sm" class:btn-primary={tab === 'payments'} onclick={() => (tab = 'payments')}>
        Payment reviews ({overview.paymentReviews.filter((p: any) => p.status === 'pending').length} pending)
      </button>
      <button type="button" class="btn btn-sm" class:btn-primary={tab === 'reports'} onclick={() => (tab = 'reports')}>
        Reports ({overview.reports.filter((r: any) => r.status === 'open').length} open)
      </button>
      <button type="button" class="btn btn-sm" class:btn-primary={tab === 'masjids'} onclick={() => (tab = 'masjids')}>
        Masjids ({overview.masjids.length})
      </button>
      <button type="button" class="btn btn-sm" class:btn-primary={tab === 'audit'} onclick={() => (tab = 'audit')}>
        Audit log ({overview.auditLogs.length})
      </button>
    </div>

    {#if tab === 'cases'}
      <table class="omn-table">
        <thead>
          <tr>
            <th>Masjid &amp; contact</th>
            <th>Private documents</th>
            <th>Call verification notes</th>
            <th>Status &amp; actions</th>
          </tr>
        </thead>
        <tbody>
          {#each overview.cases as vc (vc.id)}
            <tr>
              <td>
                <strong>{vc.masjid?.name}</strong>
                <div class="muted">{vc.masjid?.city} — {vc.masjid?.address}</div>
                <div class="num" style="margin-top: 4px;">
                  Phone: {vc.masjid?.phone || '—'} · WhatsApp: {vc.masjid?.whatsapp || '—'}
                </div>
              </td>
              <td>
                {#if vc.documents.length === 0}
                  <span class="muted">None (or deleted on reject)</span>
                {:else}
                  {#each vc.documents as doc (doc.id)}
                    <div style="margin-bottom: 4px;">
                      <span class="badge">{doc.docType}</span>
                      <span style="margin-left: 4px;">{doc.fileName}</span>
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
                <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                  <button type="button" class="btn btn-primary btn-sm" onclick={() => decideCase(vc.id, 'approved')}>
                    Approve
                  </button>
                  <button type="button" class="btn btn-sm" onclick={() => decideCase(vc.id, 'needs_info')}>
                    Request info
                  </button>
                  <button type="button" class="btn btn-sm" onclick={() => decideCase(vc.id, 'rejected')}>
                    Reject
                  </button>
                </div>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else if tab === 'payments'}
      <table class="omn-table">
        <thead>
          <tr>
            <th>Masjid</th>
            <th>Method</th>
            <th>Account / UPI details</th>
            <th>Status</th>
            <th style="text-align: right;">Decision</th>
          </tr>
        </thead>
        <tbody>
          {#each overview.paymentReviews as pm (pm.id)}
            <tr>
              <td>
                <strong>{pm.masjidName}</strong>
                <div class="muted">{pm.masjidCity}</div>
              </td>
              <td>{pm.label} ({pm.type})</td>
              <td class="num">
                {pm.details.upiId || `${pm.details.bankName || ''} ${pm.details.accountNumber || ''} ${pm.details.ifsc || ''}`}
              </td>
              <td><span class="badge" class:badge-verified={pm.status === 'verified'}>{pm.status}</span></td>
              <td style="text-align: right;">
                {#if pm.status === 'pending'}
                  <div style="display: inline-flex; gap: 6px;">
                    <button type="button" class="btn btn-primary btn-sm" onclick={() => decidePayment(pm.id, 'verified')}>
                      Approve
                    </button>
                    <button type="button" class="btn btn-sm" onclick={() => decidePayment(pm.id, 'rejected')}>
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
      </table>
    {:else if tab === 'reports'}
      <table class="omn-table">
        <thead>
          <tr>
            <th>Target</th>
            <th>Reporter</th>
            <th>Reason &amp; details</th>
            <th>Status</th>
            <th style="text-align: right;">Action</th>
          </tr>
        </thead>
        <tbody>
          {#each overview.reports as rep (rep.id)}
            <tr>
              <td>{rep.targetType}</td>
              <td>{rep.reporterName}</td>
              <td>
                <strong>{rep.reason}</strong>
                {#if rep.details}<div class="muted">{rep.details}</div>{/if}
              </td>
              <td><span class="badge">{rep.status}</span></td>
              <td style="text-align: right;">
                {#if rep.status === 'open'}
                  <div style="display: inline-flex; gap: 6px;">
                    <button type="button" class="btn btn-primary btn-sm" onclick={() => resolveReport(rep.id, 'resolved')}>
                      Resolve
                    </button>
                    <button type="button" class="btn btn-sm" onclick={() => resolveReport(rep.id, 'dismissed')}>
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
      </table>
    {:else if tab === 'masjids'}
      <table class="omn-table">
        <thead>
          <tr>
            <th>Masjid</th>
            <th>City</th>
            <th>Status</th>
            <th style="text-align: right;">Moderation</th>
          </tr>
        </thead>
        <tbody>
          {#each overview.masjids as m (m.id)}
            <tr>
              <td><a href="/masjid/{m.slug}">{m.name}</a></td>
              <td>{m.city}</td>
              <td><span class="badge" class:badge-verified={m.status === 'verified'}>{m.status}</span></td>
              <td style="text-align: right;">
                {#if m.status === 'suspended'}
                  <button type="button" class="btn btn-primary btn-sm" onclick={() => toggleSuspend(m.id, false)}>
                    Restore
                  </button>
                {:else}
                  <button type="button" class="btn btn-sm" onclick={() => toggleSuspend(m.id, true)}>
                    Suspend
                  </button>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else if tab === 'audit'}
      <table class="omn-table">
        <thead>
          <tr>
            <th>Timestamp (UTC)</th>
            <th>Actor</th>
            <th>Action</th>
            <th>Entity</th>
            <th>Change</th>
          </tr>
        </thead>
        <tbody>
          {#each overview.auditLogs as log (log.id)}
            <tr>
              <td class="num muted">{new Date(log.createdAt).toISOString().replace('T', ' ').slice(0, 19)}</td>
              <td>{log.actorEmail}</td>
              <td><strong>{log.action}</strong></td>
              <td>{log.entityType}</td>
              <td class="muted">{JSON.stringify(log.afterJson)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {/if}
</div>

<style>
  .tab-bar {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin: 18px 0 16px;
    padding-bottom: 14px;
    border-bottom: 1px solid var(--line-strong);
  }
</style>
