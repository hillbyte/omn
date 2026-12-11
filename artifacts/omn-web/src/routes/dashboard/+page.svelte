<script lang="ts">
  import { onMount } from 'svelte'
  import { apiFetch, formatMoney } from '$lib/api'
  import OsmMap from '$lib/components/OsmMap.svelte'

  interface UserInfo {
    id: string
    email: string
    name: string
    role: string
  }

  interface ManagedMasjid {
    masjidId: string
    name: string
    slug: string
    city: string
    status: string
    role: string
  }

  interface InboxClaim {
    id: string
    donorName: string
    kind: string
    quantity: number
    amountMinor: number
    currency: string
    paymentRef: string | null
    status: string
    dayNumber: number
    date: string
  }

  let user = $state<UserInfo | null>(null)
  let managed = $state<ManagedMasjid[]>([])
  let selectedMasjid = $state<ManagedMasjid | null>(null)
  let masjidDetail = $state<any>(null)
  let inbox = $state<InboxClaim[]>([])

  let tab = $state<'inbox' | 'fund' | 'documents' | 'prayers' | 'payments' | 'register'>('inbox')
  let authMode = $state<'login' | 'register'>('login')
  let email = $state('')
  let password = $state('')
  let fullName = $state('')
  let statusMsg = $state('')
  let errorMsg = $state('')
  let loading = $state(true)

  // Verification documents state
  let docs = $state<
    Array<{
      id: string
      docType: string
      fileName: string
      mimeType: string
      sizeBytes: number
      uploadedAt: string
    }>
  >([])
  let vCaseStatus = $state<string>('submitted')
  let newDocType = $state<'trust_registration' | 'utility_bill' | 'committee_id' | 'bank_proof' | 'other'>('trust_registration')
  let replaceDocId = $state<string>('')
  let pickedFileName = $state('')
  let pickedMime = $state<'application/pdf' | 'image/jpeg' | 'image/png'>('application/pdf')
  let pickedSize = $state(120000)

  // New event / need form
  let evType = $state<'urgent_need' | 'iftar_fund' | 'fundraiser' | 'community' | 'volunteer_drive'>('urgent_need')
  let evTitle = $state('')
  let evDesc = $state('')
  let evGoalInr = $state(25000)

  // New payment method form
  let pmType = $state<'upi' | 'bank' | 'gateway_razorpay' | 'gateway_stripe' | 'link'>('upi')
  let pmLabel = $state('')
  let pmUpiId = $state('')
  let pmBankName = $state('')
  let pmAccountNumber = $state('')
  let pmIfsc = $state('')

  // Register new masjid wizard (OpenStreetMap pin picker)
  let newName = $state('')
  let newCity = $state('Bengaluru')
  let newAddress = $state('')
  let newLat = $state(12.9716)
  let newLng = $state(77.5946)
  let newPhone = $state('')
  let newWhatsapp = $state('')
  let newUpi = $state('')
  let newDocName = $state('waqf-trust-registration.pdf')

  async function loadSession() {
    loading = true
    try {
      const res = await apiFetch<{ user: UserInfo | null; masjids: ManagedMasjid[] }>(
        '/v1/auth/me?audience=web',
      )
      user = res.data.user
      managed = res.data.masjids
      if (managed.length > 0 && !selectedMasjid) {
        selectedMasjid = managed[0]!
      }
      if (selectedMasjid) {
        await loadMasjidWorkspace(selectedMasjid)
      }
    } finally {
      loading = false
    }
  }

  async function loadMasjidWorkspace(m: ManagedMasjid) {
    const [detailRes, claimsRes, docsRes] = await Promise.all([
      apiFetch<any>(`/v1/masjids/${m.slug}`),
      apiFetch<{ claims: InboxClaim[] }>(`/v1/masjids/${m.masjidId}/claims`),
      apiFetch<{ verificationCase: { status: string } | null; documents: typeof docs }>(
        `/v1/masjids/${m.masjidId}/documents`,
      ),
    ])
    masjidDetail = detailRes.data
    inbox = claimsRes.data.claims
    docs = docsRes.data.documents
    vCaseStatus = docsRes.data.verificationCase?.status ?? m.status
  }

  function handleDocFilePick(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return
    pickedFileName = file.name
    pickedSize = Math.max(1, file.size)
    if (file.type === 'image/jpeg' || file.name.toLowerCase().endsWith('.jpg') || file.name.toLowerCase().endsWith('.jpeg')) {
      pickedMime = 'image/jpeg'
    } else if (file.type === 'image/png' || file.name.toLowerCase().endsWith('.png')) {
      pickedMime = 'image/png'
    } else {
      pickedMime = 'application/pdf'
    }
  }

  async function uploadOrUpdateDocument(e: SubmitEvent) {
    e.preventDefault()
    if (!selectedMasjid) return
    errorMsg = ''
    statusMsg = ''
    if (!pickedFileName.trim()) {
      errorMsg = 'Choose a PDF, JPG, or PNG file first.'
      return
    }
    try {
      await apiFetch(`/v1/masjids/${selectedMasjid.masjidId}/documents`, {
        method: 'POST',
        body: JSON.stringify({
          docType: newDocType,
          fileName: pickedFileName.trim(),
          mimeType: pickedMime,
          sizeBytes: pickedSize,
          replaceDocId: replaceDocId || undefined,
        }),
      })
      statusMsg = replaceDocId
        ? 'Document replaced and logged for staff review.'
        : 'Document uploaded and logged for staff review.'
      pickedFileName = ''
      replaceDocId = ''
      await loadMasjidWorkspace(selectedMasjid)
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Document upload failed.'
    }
  }

  async function removeDocument(docId: string) {
    if (!selectedMasjid) return
    errorMsg = ''
    statusMsg = ''
    await apiFetch(`/v1/masjids/${selectedMasjid.masjidId}/documents/${docId}`, {
      method: 'DELETE',
    })
    statusMsg = 'Document removed.'
    await loadMasjidWorkspace(selectedMasjid)
  }

  async function handleAuth(e: SubmitEvent) {
    e.preventDefault()
    errorMsg = ''
    statusMsg = ''
    try {
      if (authMode === 'login') {
        await apiFetch('/v1/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password, audience: 'web' }),
        })
      } else {
        await apiFetch('/v1/auth/register', {
          method: 'POST',
          body: JSON.stringify({ email, password, name: fullName }),
        })
      }
      await loadSession()
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Authentication failed.'
    }
  }

  function fillDemoManager() {
    authMode = 'login'
    email = 'manager@masjidebilal.org'
    password = 'OmnManager2026!'
  }

  async function signOut() {
    await apiFetch('/v1/auth/logout?audience=web', { method: 'POST' })
    user = null
    managed = []
    selectedMasjid = null
    masjidDetail = null
    inbox = []
  }

  async function confirmClaim(claimId: string) {
    errorMsg = ''
    statusMsg = ''
    await apiFetch(`/v1/claims/${claimId}/confirm`, { method: 'POST' })
    statusMsg = 'Claim confirmed. That night’s gap is now marked covered.'
    if (selectedMasjid) await loadMasjidWorkspace(selectedMasjid)
  }

  async function cancelClaim(claimId: string) {
    errorMsg = ''
    statusMsg = ''
    await apiFetch(`/v1/claims/${claimId}/cancel`, { method: 'POST' })
    statusMsg = 'Claim cancelled and the gap has been reopened.'
    if (selectedMasjid) await loadMasjidWorkspace(selectedMasjid)
  }

  async function saveDayTarget(day: any) {
    errorMsg = ''
    statusMsg = ''
    await apiFetch(`/v1/funds/days/${day.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        targetMinor: Number(day.targetMinor),
        needMeals: Number(day.needMeals),
        needWater: Number(day.needWater),
        needVolunteers: Number(day.needVolunteers),
      }),
    })
    statusMsg = `Saved targets for Night ${day.dayNumber}.`
    if (selectedMasjid) await loadMasjidWorkspace(selectedMasjid)
  }

  async function createEvent(e: SubmitEvent) {
    e.preventDefault()
    if (!selectedMasjid) return
    errorMsg = ''
    statusMsg = ''
    await apiFetch('/v1/events', {
      method: 'POST',
      body: JSON.stringify({
        masjidId: selectedMasjid.masjidId,
        type: evType,
        title: evTitle,
        description: evDesc,
        goalMinor: Math.round(evGoalInr * 100),
        currency: 'INR',
      }),
    })
    evTitle = ''
    evDesc = ''
    statusMsg = 'Event created.'
    await loadMasjidWorkspace(selectedMasjid)
  }

  async function savePrayerTimes(e: SubmitEvent) {
    e.preventDefault()
    if (!selectedMasjid || !masjidDetail) return
    await apiFetch(`/v1/masjids/${selectedMasjid.masjidId}/prayer-times`, {
      method: 'PATCH',
      body: JSON.stringify(masjidDetail.masjid.prayerTimes),
    })
    statusMsg = 'Prayer times updated.'
  }

  async function submitPaymentMethod(e: SubmitEvent) {
    e.preventDefault()
    if (!selectedMasjid) return
    errorMsg = ''
    statusMsg = ''
    try {
      await apiFetch(`/v1/masjids/${selectedMasjid.masjidId}/payment-methods`, {
        method: 'POST',
        body: JSON.stringify({
          type: pmType,
          label: pmLabel,
          details:
            pmType === 'upi'
              ? { upiId: pmUpiId, payeeName: selectedMasjid.name }
              : { bankName: pmBankName, accountNumber: pmAccountNumber, ifsc: pmIfsc },
        }),
      })
      pmLabel = ''
      pmUpiId = ''
      statusMsg =
        'Payment method submitted for OMN staff review. Public payments are paused until approved.'
      await loadMasjidWorkspace(selectedMasjid)
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Failed to submit payment method.'
    }
  }

  async function registerMasjid(e: SubmitEvent) {
    e.preventDefault()
    errorMsg = ''
    statusMsg = ''
    try {
      const res = await apiFetch<{ masjid: { id: string; name: string; slug: string; city: string; status: string } }>(
        '/v1/masjids',
        {
          method: 'POST',
          body: JSON.stringify({
            name: newName,
            city: newCity,
            address: newAddress,
            lat: newLat,
            lng: newLng,
            phone: newPhone || undefined,
            whatsapp: newWhatsapp || undefined,
            upiId: newUpi || undefined,
            docFileName: newDocName,
          }),
        },
      )
      statusMsg = `Submitted "${res.data.masjid.name}" to the OMN verification queue.`
      newName = ''
      newAddress = ''
      await loadSession()
      tab = 'inbox'
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Could not register masjid.'
    }
  }

  onMount(loadSession)
</script>

<div class="container" style="padding-top: 28px;">
  <div style="display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap;">
    <div>
      <h1>Masjid manager</h1>
      <p class="muted" style="margin-top: 4px;">
        Confirm donations, edit daily iftar targets, update prayer times, and submit verification.
      </p>
    </div>
    {#if user}
      <div style="display: flex; align-items: center; gap: 12px;">
        <span class="muted" style="font-size: 14px;">Signed in as <strong>{user.email}</strong></span>
        <button type="button" class="btn btn-sm" onclick={signOut}>Sign out</button>
      </div>
    {/if}
  </div>

  {#if loading}
    <p class="muted" style="margin-top: 24px;">Loading workspace...</p>
  {:else if !user}
    <div class="panel" style="max-width: 480px; margin-top: 24px;">
      <div style="display: flex; gap: 8px; margin-bottom: 16px;">
        <button
          type="button"
          class="btn btn-sm"
          class:btn-primary={authMode === 'login'}
          onclick={() => (authMode = 'login')}
        >
          Sign in
        </button>
        <button
          type="button"
          class="btn btn-sm"
          class:btn-primary={authMode === 'register'}
          onclick={() => (authMode = 'register')}
        >
          Create account
        </button>
        <button type="button" class="btn btn-sm" onclick={fillDemoManager}>
          Fill demo manager
        </button>
      </div>

      {#if errorMsg}
        <div class="notice" style="margin-bottom: 14px;">
          <strong>[!]</strong>
          <span>{errorMsg}</span>
        </div>
      {/if}

      <form onsubmit={handleAuth} style="display: flex; flex-direction: column; gap: 14px;">
        {#if authMode === 'register'}
          <div class="field">
            <label class="label" for="reg-name">Full name</label>
            <input id="reg-name" class="input" bind:value={fullName} required />
          </div>
        {/if}
        <div class="field">
          <label class="label" for="auth-email">Email</label>
          <input id="auth-email" class="input" type="email" bind:value={email} required />
        </div>
        <div class="field">
          <label class="label" for="auth-pass">Password</label>
          <input id="auth-pass" class="input" type="password" bind:value={password} required />
        </div>
        <button type="submit" class="btn btn-primary">
          {authMode === 'login' ? 'Sign in to dashboard' : 'Register & continue'}
        </button>
      </form>
    </div>
  {:else}
    {#if statusMsg}
      <div class="notice notice-pine" style="margin-top: 16px;"><span>{statusMsg}</span></div>
    {/if}
    {#if errorMsg}
      <div class="notice" style="margin-top: 16px;"><strong>[!]</strong><span>{errorMsg}</span></div>
    {/if}

    <div class="tab-bar">
      <button type="button" class="btn btn-sm" class:btn-primary={tab === 'inbox'} onclick={() => (tab = 'inbox')}>
        Confirmations inbox ({inbox.filter((c) => c.status === 'paid' || c.status === 'pledged').length})
      </button>
      <button type="button" class="btn btn-sm" class:btn-primary={tab === 'fund'} onclick={() => (tab = 'fund')}>
        Needs, events &amp; fund
      </button>
      <button type="button" class="btn btn-sm" class:btn-primary={tab === 'documents'} onclick={() => (tab = 'documents')}>
        Documents ({docs.length})
      </button>
      <button type="button" class="btn btn-sm" class:btn-primary={tab === 'prayers'} onclick={() => (tab = 'prayers')}>
        Prayer times
      </button>
      <button type="button" class="btn btn-sm" class:btn-primary={tab === 'payments'} onclick={() => (tab = 'payments')}>
        Payment methods
      </button>
      <button type="button" class="btn btn-sm" class:btn-primary={tab === 'register'} onclick={() => (tab = 'register')}>
        + Register masjid
      </button>
    </div>

    {#if selectedMasjid && tab !== 'register'}
      <div style="display: flex; align-items: center; justify-content: space-between; margin: 16px 0; flex-wrap: wrap; gap: 12px;">
        <div>
          <strong>{selectedMasjid.name}</strong>
          <span class="badge" class:badge-verified={selectedMasjid.status === 'verified'} style="margin-left: 8px;">
            {selectedMasjid.status}
          </span>
        </div>
        <a href="/masjid/{selectedMasjid.slug}" class="btn btn-sm">View public profile</a>
      </div>
    {/if}

    {#if tab === 'inbox'}
      <h2 style="margin-bottom: 12px;">Confirmations inbox</h2>
      <p class="muted" style="font-size: 14px; margin-bottom: 16px;">
        Confirm receipt or delivery before a gap is counted as covered on the public Night Strip.
      </p>
      {#if inbox.length === 0}
        <div class="panel"><p class="muted">No claims to review yet.</p></div>
      {:else}
        <table class="omn-table">
          <thead>
            <tr>
              <th>Night</th>
              <th>Donor / volunteer</th>
              <th>Contribution</th>
              <th>Reference</th>
              <th>Status</th>
              <th style="text-align: right;">Action</th>
            </tr>
          </thead>
          <tbody>
            {#each inbox as cl (cl.id)}
              <tr>
                <td class="num">Night {cl.dayNumber} ({cl.date})</td>
                <td>{cl.donorName}</td>
                <td class="num">
                  {cl.kind === 'money'
                    ? formatMoney(cl.amountMinor, cl.currency)
                    : `${cl.quantity} ${cl.kind}`}
                </td>
                <td class="muted">{cl.paymentRef || '—'}</td>
                <td>
                  <span class="badge" class:badge-verified={cl.status === 'confirmed'}>
                    {cl.status}
                  </span>
                </td>
                <td style="text-align: right;">
                  {#if cl.status === 'pledged' || cl.status === 'paid'}
                    <div style="display: inline-flex; gap: 6px;">
                      <button type="button" class="btn btn-primary btn-sm" onclick={() => confirmClaim(cl.id)}>
                        Confirm
                      </button>
                      <button type="button" class="btn btn-sm" onclick={() => cancelClaim(cl.id)}>
                        Cancel
                      </button>
                    </div>
                  {:else}
                    <span class="muted">—</span>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
    {:else if tab === 'fund'}
      <div class="two-col">
        <div>
          <h2 style="margin-bottom: 12px;">Edit daily targets</h2>
          {#if masjidDetail?.nightStrip?.days}
            <div style="max-height: 480px; overflow-y: auto; border: 1px solid var(--line);">
              <table class="omn-table">
                <thead>
                  <tr>
                    <th>Night</th>
                    <th>Target (paise)</th>
                    <th>Meals</th>
                    <th>Water</th>
                    <th>Vol.</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {#each masjidDetail.nightStrip.days as d (d.id)}
                    <tr>
                      <td class="num">N{d.dayNumber} {d.isTonight ? '(Tonight)' : ''}</td>
                      <td><input class="input num" style="width: 110px;" type="number" bind:value={d.targetMinor} /></td>
                      <td><input class="input num" style="width: 72px;" type="number" bind:value={d.needMeals} /></td>
                      <td><input class="input num" style="width: 64px;" type="number" bind:value={d.needWater} /></td>
                      <td><input class="input num" style="width: 64px;" type="number" bind:value={d.needVolunteers} /></td>
                      <td>
                        <button type="button" class="btn btn-sm" onclick={() => saveDayTarget(d)}>Save</button>
                      </td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {:else}
            <p class="muted">Create an iftar fund event on the right to generate a 30-night schedule.</p>
          {/if}
        </div>

        <form onsubmit={createEvent} class="panel" style="display: flex; flex-direction: column; gap: 14px;">
          <h3>Post a masjid need or event</h3>
          <div class="field">
            <label class="label" for="ev-type">Category</label>
            <select id="ev-type" class="select" bind:value={evType}>
              <option value="urgent_need">Masjid need (repairs, bills, mats, utilities)</option>
              <option value="iftar_fund">Ramadan iftar fund (30-night calendar)</option>
              <option value="fundraiser">General fundraiser</option>
              <option value="community">Community event / class</option>
              <option value="volunteer_drive">Volunteer drive</option>
            </select>
          </div>
          <div class="field">
            <label class="label" for="ev-title">Title</label>
            <input id="ev-title" class="input" bind:value={evTitle} required placeholder="e.g. Wudu area tap repair or Ramadan iftar" />
          </div>
          <div class="field">
            <label class="label" for="ev-desc">Short description</label>
            <textarea id="ev-desc" class="textarea" bind:value={evDesc}></textarea>
          </div>
          <div class="field">
            <label class="label" for="ev-goal">Target amount (INR, 0 for open event)</label>
            <input id="ev-goal" class="input num" type="number" min="0" bind:value={evGoalInr} />
          </div>
          <button type="submit" class="btn btn-primary">Publish</button>
        </form>
      </div>
    {:else if tab === 'documents'}
      <div class="two-col">
        <div>
          <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 12px;">
            <h2>Verification documents</h2>
            <span class="badge" class:badge-verified={vCaseStatus === 'approved'}>{vCaseStatus}</span>
          </div>
          <p class="muted" style="font-size: 14px; margin-bottom: 14px;">
            Private and visible only to OMN staff reviewers. Upload updated certificates or utility bills anytime.
          </p>
          {#if docs.length === 0}
            <div class="panel"><p class="muted">No documents uploaded yet.</p></div>
          {:else}
            <table class="omn-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>File</th>
                  <th>Size</th>
                  <th style="text-align: right;">Actions</th>
                </tr>
              </thead>
              <tbody>
                {#each docs as doc (doc.id)}
                  <tr>
                    <td><span class="badge">{doc.docType.replace('_', ' ')}</span></td>
                    <td>{doc.fileName}</td>
                    <td class="num muted">{Math.max(1, Math.round(doc.sizeBytes / 1024))} KB</td>
                    <td style="text-align: right;">
                      <div style="display: inline-flex; gap: 6px;">
                        <button
                          type="button"
                          class="btn btn-sm"
                          onclick={() => {
                            replaceDocId = doc.id
                            newDocType = doc.docType as typeof newDocType
                          }}
                        >
                          Replace
                        </button>
                        <button type="button" class="btn btn-sm" onclick={() => removeDocument(doc.id)}>
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          {/if}
        </div>

        <form onsubmit={uploadOrUpdateDocument} class="panel" style="display: flex; flex-direction: column; gap: 14px;">
          <h3>{replaceDocId ? 'Replace selected document' : 'Upload or update document'}</h3>
          <div class="field">
            <label class="label" for="doc-type">Document type</label>
            <select id="doc-type" class="select" bind:value={newDocType}>
              <option value="trust_registration">Trust / Waqf registration</option>
              <option value="utility_bill">Utility bill (address proof)</option>
              <option value="committee_id">Committee office-bearer ID</option>
              <option value="bank_proof">Bank / UPI verification letter</option>
              <option value="other">Other supporting document</option>
            </select>
          </div>
          <div class="field">
            <label class="label" for="doc-file">Choose PDF, JPG, or PNG (max 10 MB)</label>
            <input
              id="doc-file"
              class="input"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              onchange={handleDocFilePick}
            />
          </div>
          <div class="field">
            <label class="label" for="doc-name">File name</label>
            <input
              id="doc-name"
              class="input"
              bind:value={pickedFileName}
              placeholder="e.g. waqf-certificate-2026.pdf"
              required
            />
          </div>
          <div style="display: flex; gap: 8px;">
            <button type="submit" class="btn btn-primary">
              {replaceDocId ? 'Save replacement' : 'Upload document'}
            </button>
            {#if replaceDocId}
              <button type="button" class="btn" onclick={() => (replaceDocId = '')}>Cancel replace</button>
            {/if}
          </div>
        </form>
      </div>
    {:else if tab === 'prayers' && masjidDetail}
      <form onsubmit={savePrayerTimes} class="panel" style="max-width: 560px;">
        <h2 style="margin-bottom: 14px;">Jamaat &amp; adhan times</h2>
        <table class="omn-table" style="margin-bottom: 16px;">
          <thead>
            <tr>
              <th>Prayer</th>
              <th>Adhan</th>
              <th>Jamaat</th>
            </tr>
          </thead>
          <tbody>
            {#each ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as key}
              <tr>
                <td style="text-transform: capitalize;">{key}</td>
                <td><input class="input num" bind:value={masjidDetail.masjid.prayerTimes[key].adhan} /></td>
                <td><input class="input num" bind:value={masjidDetail.masjid.prayerTimes[key].jamaat} /></td>
              </tr>
            {/each}
          </tbody>
        </table>
        <button type="submit" class="btn btn-primary">Save prayer times</button>
      </form>
    {:else if tab === 'payments' && masjidDetail}
      <div class="two-col">
        <div>
          <h2 style="margin-bottom: 12px;">Configured payment methods</h2>
          <table class="omn-table">
            <thead>
              <tr>
                <th>Label</th>
                <th>Type</th>
                <th>Details</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {#each masjidDetail.paymentMethods as pm (pm.id)}
                <tr>
                  <td>{pm.label}</td>
                  <td>{pm.type}</td>
                  <td class="num">{pm.details.upiId || pm.details.accountNumber || pm.details.paymentUrl || '—'}</td>
                  <td><span class="badge" class:badge-verified={pm.status === 'verified'}>{pm.status}</span></td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>

        <form onsubmit={submitPaymentMethod} class="panel" style="display: flex; flex-direction: column; gap: 14px;">
          <h3>Add or change payment method</h3>
          <div class="notice">
            <strong>[!]</strong>
            <span>Submitting a new payment method pauses public payments until OMN staff re-approve it.</span>
          </div>
          <div class="field">
            <label class="label" for="pm-type">Method</label>
            <select id="pm-type" class="select" bind:value={pmType}>
              <option value="upi">Direct UPI</option>
              <option value="bank">Bank transfer</option>
              <option value="gateway_razorpay">Razorpay Route</option>
              <option value="gateway_stripe">Stripe Connect</option>
              <option value="link">Payment link</option>
            </select>
          </div>
          <div class="field">
            <label class="label" for="pm-label">Label</label>
            <input id="pm-label" class="input" bind:value={pmLabel} required placeholder="e.g. Trust UPI Account" />
          </div>
          {#if pmType === 'upi'}
            <div class="field">
              <label class="label" for="pm-upi">UPI ID</label>
              <input id="pm-upi" class="input" bind:value={pmUpiId} required placeholder="masjid.trust@sbi" />
            </div>
          {:else}
            <div class="field">
              <label class="label" for="pm-bank">Bank name</label>
              <input id="pm-bank" class="input" bind:value={pmBankName} />
            </div>
            <div class="field">
              <label class="label" for="pm-acc">Account number</label>
              <input id="pm-acc" class="input" bind:value={pmAccountNumber} />
            </div>
            <div class="field">
              <label class="label" for="pm-ifsc">IFSC</label>
              <input id="pm-ifsc" class="input" bind:value={pmIfsc} />
            </div>
          {/if}
          <button type="submit" class="btn btn-primary">Submit for re-verification</button>
        </form>
      </div>
    {:else if tab === 'register'}
      <form onsubmit={registerMasjid} class="two-col">
        <div class="panel" style="display: flex; flex-direction: column; gap: 14px;">
          <h2>Register a masjid for verification</h2>
          <p class="muted" style="font-size: 14px;">
            An OMN staff reviewer will check your documents and call to confirm before publishing the
            verified badge and contact numbers.
          </p>
          <div class="field">
            <label class="label" for="m-name">Masjid name</label>
            <input id="m-name" class="input" bind:value={newName} required />
          </div>
          <div class="field">
            <label class="label" for="m-city">City</label>
            <input id="m-city" class="input" bind:value={newCity} required />
          </div>
          <div class="field">
            <label class="label" for="m-addr">Full street address</label>
            <textarea id="m-addr" class="textarea" bind:value={newAddress} required></textarea>
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
            <div class="field">
              <label class="label" for="m-phone">Phone (hidden until verified)</label>
              <input id="m-phone" class="input" bind:value={newPhone} placeholder="+91 ..." />
            </div>
            <div class="field">
              <label class="label" for="m-wa">WhatsApp</label>
              <input id="m-wa" class="input" bind:value={newWhatsapp} placeholder="+91 ..." />
            </div>
          </div>
          <div class="field">
            <label class="label" for="m-upi">Verified trust UPI ID (optional)</label>
            <input id="m-upi" class="input" bind:value={newUpi} placeholder="trust@bank" />
          </div>
          <div class="field">
            <label class="label" for="m-doc">Registration document reference (private, admin-only)</label>
            <input id="m-doc" class="input" bind:value={newDocName} required />
          </div>
          <button type="submit" class="btn btn-primary">Submit verification case</button>
        </div>

        <div>
          <h3 style="margin-bottom: 10px;">Pin masjid location on OpenStreetMap</h3>
          <OsmMap
            picker={true}
            center={[newLat, newLng]}
            zoom={12}
            height="380px"
            onPick={(c) => {
              newLat = c.lat
              newLng = c.lng
            }}
          />
          <p class="num muted" style="font-size: 14px; margin-top: 8px;">
            Selected coordinates: {newLat}, {newLng}
          </p>
        </div>
      </form>
    {/if}
  {/if}
</div>

<style>
  .tab-bar {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin-top: 20px;
    padding-bottom: 16px;
    border-bottom: 1px solid var(--line-strong);
  }

  .two-col {
    display: grid;
    grid-template-columns: 1.2fr 1fr;
    gap: 28px;
    align-items: start;
  }

  @media (max-width: 860px) {
    .two-col {
      grid-template-columns: 1fr;
    }
  }
</style>
