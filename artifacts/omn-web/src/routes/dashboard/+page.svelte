<script lang="ts">
  import { onDestroy, onMount } from 'svelte'
  import { apiBlob, apiFetch, formatMoney } from '$lib/api'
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
  let pickedFile = $state<File | null>(null)
  let pickedFileName = $state('')

  // New event / need form
  let evType = $state<'urgent_need' | 'iftar_fund' | 'fundraiser' | 'community' | 'volunteer_drive'>('urgent_need')
  let evTitle = $state('')
  let evDesc = $state('')
  let evGoalInr = $state(25000)
  let eventImage = $state<File | null>(null)
  let eventImageName = $state('')
  let currentEventImageUrl = $state('')
  let removeEventImage = $state(false)
  let editingEventId = $state('')
  let documentPreviewUrl = $state('')
  let documentPreviewName = $state('')
  let documentPreviewMime = $state('')
  let documentPreviewLoading = $state(false)
  let documentPreviewError = $state('')
  let documentPreviewRequest = 0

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
    if (file.size < 1 || file.size > 10 * 1024 * 1024) {
      errorMsg = 'Choose a non-empty PDF, JPG, or PNG file under 10 MB.'
      input.value = ''
      pickedFile = null
      pickedFileName = ''
      return
    }
    errorMsg = ''
    pickedFile = file
    pickedFileName = file.name
  }

  async function uploadOrUpdateDocument(e: SubmitEvent) {
    e.preventDefault()
    const formElement = e.currentTarget as HTMLFormElement
    if (!selectedMasjid) return
    errorMsg = ''
    statusMsg = ''
    if (!pickedFile) {
      errorMsg = 'Choose a PDF, JPG, or PNG file first.'
      return
    }
    try {
      const formData = new FormData()
      formData.append('docType', newDocType)
      formData.append('file', pickedFile)
      if (replaceDocId) formData.append('replaceDocId', replaceDocId)
      await apiFetch(`/v1/masjids/${selectedMasjid.masjidId}/documents`, {
        method: 'POST',
        body: formData,
      })
      statusMsg = replaceDocId
        ? 'Document replaced and logged for staff review.'
        : 'Document uploaded and logged for staff review.'
      pickedFileName = ''
      pickedFile = null
      replaceDocId = ''
      formElement.reset()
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
    closeDocumentPreview()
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
    try {
      const form = new FormData()
      form.append('masjidId', selectedMasjid.masjidId)
      form.append('type', evType)
      form.append('title', evTitle)
      form.append('description', evDesc)
      form.append('goalMinor', String(Math.round(Number(evGoalInr) * 100)))
      form.append('currency', 'INR')
      if (eventImage) form.append('file', eventImage)
      if (editingEventId && removeEventImage) form.append('removeImage', 'true')
      await apiFetch(editingEventId ? `/v1/events/${editingEventId}` : '/v1/events', {
        method: editingEventId ? 'PATCH' : 'POST',
        body: form,
      })
      statusMsg = editingEventId
        ? removeEventImage
          ? 'Post updated and its image removed.'
          : eventImage
            ? 'Post updated with the replacement image.'
            : 'Post details saved.'
        : eventImage
          ? 'Post published with its image.'
          : 'Event created.'
      resetEventForm()
      await loadMasjidWorkspace(selectedMasjid)
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Could not save this post.'
    }
  }

  function resetEventForm() {
    editingEventId = ''
    evTitle = ''
    evDesc = ''
    evGoalInr = 25000
    eventImage = null
    eventImageName = ''
    currentEventImageUrl = ''
    removeEventImage = false
    const input = document.getElementById('ev-image') as HTMLInputElement | null
    if (input) input.value = ''
  }

  function editEvent(ev: any) {
    editingEventId = ev.id
    evType = ev.type
    evTitle = ev.title
    evDesc = ev.description ?? ''
    evGoalInr = Math.round((ev.goalMinor ?? 0) / 100)
    eventImage = null
    eventImageName = ''
    currentEventImageUrl = ev.imageUrl ?? ''
    removeEventImage = false
    const input = document.getElementById('ev-image') as HTMLInputElement | null
    if (input) input.value = ''
  }

  function pickEventImage(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size < 1 ||
      file.size > 5 * 1024 * 1024
    ) {
      errorMsg = 'Choose a non-empty JPG, PNG, or WebP image (5 MB or smaller).'
      input.value = ''
      eventImage = null
      eventImageName = ''
      return
    }
    errorMsg = ''
    eventImage = file
    eventImageName = file.name
    removeEventImage = false
  }

  function toggleRemoveEventImage() {
    removeEventImage = !removeEventImage
    if (removeEventImage) {
      eventImage = null
      eventImageName = ''
      const input = document.getElementById('ev-image') as HTMLInputElement | null
      if (input) input.value = ''
    }
  }

  async function previewDocument(doc: { id: string; fileName: string; mimeType: string }) {
    closeDocumentPreview()
    if (!selectedMasjid) return
    const requestId = ++documentPreviewRequest
    documentPreviewName = doc.fileName
    documentPreviewMime = doc.mimeType
    documentPreviewLoading = true
    try {
      const blob = await apiBlob(`/v1/masjids/${selectedMasjid.masjidId}/documents/${doc.id}/file`)
      const nextUrl = URL.createObjectURL(blob)
      if (requestId === documentPreviewRequest) documentPreviewUrl = nextUrl
      else URL.revokeObjectURL(nextUrl)
    } catch (err) {
      if (requestId === documentPreviewRequest) documentPreviewError = err instanceof Error ? err.message : 'Could not load this document.'
    } finally {
      if (requestId === documentPreviewRequest) documentPreviewLoading = false
    }
  }

  function closeDocumentPreview() {
    documentPreviewRequest += 1
    if (documentPreviewUrl) URL.revokeObjectURL(documentPreviewUrl)
    documentPreviewUrl = ''
    documentPreviewName = ''
    documentPreviewMime = ''
    documentPreviewError = ''
    documentPreviewLoading = false
  }

  onDestroy(closeDocumentPreview)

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
          }),
        },
      )
      statusMsg = `Submitted "${res.data.masjid.name}" to the OMN verification queue. Upload its actual files from the Documents tab.`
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
          <section class="manager-posts" aria-labelledby="your-posts-title">
            <h3 id="your-posts-title">Your active posts</h3>
            {#if !(masjidDetail?.events?.length)}
              <p class="muted" style="margin-top: 8px;">Your masjid has no active posts yet.</p>
            {:else}
              <ul>
                {#each masjidDetail.events as ev (ev.id)}
                  <li data-testid="manager-post-{ev.id}">
                    <div><strong>{ev.title}</strong><span class="muted">{ev.type.replaceAll('_', ' ')}</span></div>
                    <button type="button" class="btn btn-sm" data-testid="edit-post-{ev.id}" onclick={() => editEvent(ev)}>Edit post</button>
                  </li>
                {/each}
              </ul>
            {/if}
          </section>
        </div>

        <form onsubmit={createEvent} class="panel" style="display: flex; flex-direction: column; gap: 14px;">
          <h3>{editingEventId ? 'Edit your post' : 'Post a masjid need or event'}</h3>
          {#if !editingEventId}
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
          {/if}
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
            <input id="ev-goal" class="input num" type="number" min="0" bind:value={evGoalInr} disabled={!!editingEventId} />
          </div>
          <div class="field">
            <label class="label" for="ev-image">Post image (optional, JPG, PNG, or WebP up to 5 MB)</label>
            <input id="ev-image" class="input" type="file" accept="image/jpeg,image/png,image/webp" onchange={pickEventImage} />
          </div>
          {#if editingEventId && currentEventImageUrl && !removeEventImage && !eventImage}
            <div class="current-image"><img src={currentEventImageUrl} alt="Current post artwork" /><span class="muted">Current image — choosing a file replaces it.</span></div>
          {/if}
          {#if eventImageName}<p class="muted" data-testid="event-image-selected">Selected: {eventImageName}</p>{/if}
          {#if editingEventId}
            <label class="image-remove"><input type="checkbox" checked={removeEventImage} onchange={toggleRemoveEventImage} /> Remove the current image</label>
            {#if removeEventImage}<p class="muted">Image will be removed when you save.</p>{/if}
          {/if}
          <div class="form-actions">
            <button type="submit" class="btn btn-primary" data-testid="save-event-post">{editingEventId ? 'Save changes' : 'Publish'}</button>
            {#if editingEventId}<button type="button" class="btn" onclick={resetEventForm}>Cancel edit</button>{/if}
          </div>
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
            Private and visible to this masjid's owners and managers and OMN staff reviewers. Upload updated certificates or utility bills anytime.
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
                          data-testid="preview-document-{doc.id}"
                          type="button"
                          class="btn btn-sm"
                          onclick={() => previewDocument(doc)}
                        >
                          Preview / download
                        </button>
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
          {#if documentPreviewLoading}
            <div class="panel doc-preview-state" aria-live="polite"><div class="preview-skeleton"></div><p class="muted">Loading protected document…</p></div>
          {:else if documentPreviewError}
            <div class="notice" role="alert" style="margin-top: 12px;"><span>{documentPreviewError}</span><button type="button" class="btn btn-sm" onclick={() => (documentPreviewError = '')}>Dismiss</button></div>
          {:else if documentPreviewUrl}
            <section class="panel doc-preview" data-testid="manager-document-preview" aria-label="Protected document preview">
              <div class="doc-preview-head"><strong>{documentPreviewName}</strong><div><a class="btn btn-sm" href={documentPreviewUrl} download={documentPreviewName}>Download</a><button type="button" class="btn btn-sm" onclick={closeDocumentPreview}>Close preview</button></div></div>
              {#if documentPreviewMime === 'application/pdf'}
                <iframe title="Protected PDF preview: {documentPreviewName}" src={documentPreviewUrl}></iframe>
              {:else if documentPreviewMime.startsWith('image/')}
                <img src={documentPreviewUrl} alt="Protected document: {documentPreviewName}" />
              {:else}
                <p class="muted">Preview is not available for this file type. Use Download.</p>
              {/if}
            </section>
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
              required
            />
          </div>
          {#if pickedFileName}
            <p class="muted" style="font-size: 14px;">Selected file: {pickedFileName}</p>
          {/if}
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
          <p class="muted" style="font-size: 14px;">
            After registration, upload the actual verification files from the Documents tab.
          </p>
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
  .manager-posts { margin-top: 22px; border: 1px solid var(--line); padding: 16px; }
  .manager-posts h3 { font-size: 19px; }
  .manager-posts ul { list-style: none; margin: 8px 0 0; padding: 0; }
  .manager-posts li { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 0; border-top: 1px solid var(--line); }
  .manager-posts li div { display: flex; flex-direction: column; gap: 2px; }
  .manager-posts li span { font-size: 12px; text-transform: capitalize; }
  .form-actions, .doc-preview-head, .doc-preview-head > div { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .image-remove { display: flex; align-items: center; gap: 8px; font-size: 14px; }
  .current-image { display: flex; align-items: center; gap: 12px; font-size: 13px; }
  .current-image img { width: 96px; height: 64px; object-fit: cover; border: 1px solid var(--line); }
  .doc-preview { margin-top: 14px; }
  .doc-preview iframe { display: block; width: 100%; height: 560px; border: 1px solid var(--line); margin-top: 14px; }
  .doc-preview img { display: block; max-width: 100%; max-height: 560px; object-fit: contain; margin: 14px auto 0; }
  .preview-skeleton { height: 180px; background: var(--ink-wash); margin-bottom: 10px; }

  @media (max-width: 860px) {
    .two-col {
      grid-template-columns: 1fr;
    }
  }
</style>
