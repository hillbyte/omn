<script lang="ts">
  import { onDestroy, onMount } from 'svelte'
  import { ApiRequestError, apiBlob, apiFetch, formatMoney } from '$lib/api'
  import OsmMap from '$lib/components/OsmMap.svelte'
  import OmnLogo from '$lib/components/OmnLogo.svelte'
  import PhoneNumberField from '$lib/components/PhoneNumberField.svelte'
  import { demoShortcuts } from '$lib/demo-shortcuts'
  import {
    defaultPhoneCountryCode,
    normalizePhoneNumber,
    parsePhoneNumberDraft,
    type PhoneCountryCode,
  } from '$lib/phone'
  import { groupRecords } from '$lib/table-groups'

  const MAX_UPLOAD_SIZE_BYTES = 3 * 1024 * 1024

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

  interface ManagerInvitation {
    id: string
    masjidId: string
    name: string
    slug: string
    city: string
    invitedAt: string
  }

  interface TeamInvitation {
    id: string
    email: string
    name: string
    createdAt: string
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

  interface EventContributionRow {
    id: string
    eventId: string
    eventTitle: string
    donorName: string
    amountMinor: number
    currency: string
    paymentMethodLabel: string
    paymentRef: string
    status: 'pending' | 'confirmed' | 'rejected'
    createdAt: string
    reviewedAt: string | null
  }

  let user = $state<UserInfo | null>(null)
  let managed = $state<ManagedMasjid[]>([])
  let incomingInvitations = $state<ManagerInvitation[]>([])
  let teamInvitations = $state<TeamInvitation[]>([])
  let selectedMasjid = $state<ManagedMasjid | null>(null)
  let masjidDetail = $state<any>(null)
  let inbox = $state<InboxClaim[]>([])
  let eventContributions = $state<EventContributionRow[]>([])
  let reviewingContributionId = $state('')

  let tab = $state<'welcome' | 'inbox' | 'fund' | 'profile' | 'documents' | 'prayers' | 'payments' | 'team' | 'register'>('inbox')
  let authMode = $state<'login' | 'register'>('login')
  let accessPath = $state<'owner' | 'volunteer'>('owner')
  let email = $state('')
  let password = $state('')
  let showAuthPassword = $state(false)
  let authPhone = $state('')
  let authPhoneCountryCode = $state<PhoneCountryCode>('IN')
  let resendAvailable = $state(false)
  let resendSubmitting = $state(false)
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

  let profileName = $state('')
  let profileCountry = $state('')
  let profileCity = $state('')
  let profileAddress = $state('')
  let profileLat = $state(0)
  let profileLng = $state(0)
  let profileTimezone = $state('Asia/Kolkata')
  let profilePhone = $state('')
  let profilePhoneCountryCode = $state<PhoneCountryCode>('IN')
  let profileWhatsapp = $state('')
  let profileWhatsappCountryCode = $state<PhoneCountryCode>('IN')
  let profileEmail = $state('')
  let profileDescription = $state('')
  let profileImageFile = $state<File | null>(null)
  let profileImageName = $state('')
  let profileSaving = $state(false)
  let profileImageSaving = $state(false)

  // Register new masjid wizard (OpenStreetMap pin picker)
  let newName = $state('')
  let newCity = $state('Bengaluru')
  let newAddress = $state('')
  let newLat = $state(12.9716)
  let newLng = $state(77.5946)
  let newPhone = $state('')
  let newPhoneCountryCode = $state<PhoneCountryCode>('IN')
  let newWhatsapp = $state('')
  let newWhatsappCountryCode = $state<PhoneCountryCode>('IN')
  let newMasjidEmail = $state('')
  let newUpi = $state('')
  let newDescription = $state('')
  let registerStep = $state(0)
  let registerIssue = $state('')
  let registering = $state(false)
  let authSubmitting = $state(false)
  let invitationEmail = $state('')
  let invitationSubmitting = $state(false)
  let acceptingInvitationId = $state('')
  let registrationSummary = $state<{ name: string; status: string; submittedAt: string } | null>(null)

  const registerSteps = ['Masjid details', 'Location', 'Contact & payment', 'Review']
  const eventContributionGroups = $derived(
    groupRecords(eventContributions, [
      { key: 'pending', label: 'Needs confirmation', matches: (row) => row.status === 'pending' },
      { key: 'confirmed', label: 'Confirmed', matches: (row) => row.status === 'confirmed' },
      { key: 'rejected', label: 'Rejected', matches: (row) => row.status === 'rejected' },
    ]),
  )
  const hasOwnedMasjid = $derived(managed.some((masjid) => masjid.role === 'owner'))
  const claimGroups = $derived(
    groupRecords(inbox, [
      {
        key: 'needs_confirmation',
        label: 'Needs confirmation',
        matches: (row) => row.status === 'paid' || row.status === 'pledged',
      },
      {
        key: 'completed',
        label: 'Completed or cancelled',
        matches: (row) => row.status === 'confirmed' || row.status === 'cancelled',
      },
    ]),
  )
  const eventPostGroups = $derived(
    groupRecords(masjidDetail?.events ?? [], [
      { key: 'active', label: 'Public posts', matches: (row: any) => row.status === 'active' },
      { key: 'archived', label: 'Archived posts', matches: (row: any) => row.status !== 'active' },
    ]),
  )
  const documentGroups = $derived(
    groupRecords(docs, [
      { key: 'trust_registration', label: 'Trust registration', matches: (doc) => doc.docType === 'trust_registration' },
      { key: 'utility_bill', label: 'Utility bills', matches: (doc) => doc.docType === 'utility_bill' },
      { key: 'committee_id', label: 'Committee IDs', matches: (doc) => doc.docType === 'committee_id' },
      { key: 'bank_proof', label: 'Bank proof', matches: (doc) => doc.docType === 'bank_proof' },
      { key: 'other', label: 'Other documents', matches: (doc) => doc.docType === 'other' },
    ]),
  )
  const paymentMethodGroups = $derived(
    groupRecords(masjidDetail?.paymentMethods ?? [], [
      { key: 'pending', label: 'Pending review', matches: (method: any) => method.status === 'pending' },
      { key: 'verified', label: 'Verified', matches: (method: any) => method.status === 'verified' },
      { key: 'rejected', label: 'Rejected', matches: (method: any) => method.status === 'rejected' },
    ]),
  )

  function canManageMasjid(role: string | undefined): boolean {
    return role === 'owner' || role === 'manager'
  }

  function membershipRoleLabel(role: string): string {
    if (role === 'owner') return 'Owner'
    if (role === 'manager') return 'Volunteer'
    return role
  }

  function syncProfileDraft() {
    const masjid = masjidDetail?.masjid
    if (!masjid) return
    profileName = masjid.name ?? ''
    profileCountry = masjid.country ?? ''
    profileCity = masjid.city ?? ''
    profileAddress = masjid.address ?? ''
    profileLat = Number(masjid.lat ?? 0)
    profileLng = Number(masjid.lng ?? 0)
    profileTimezone = masjid.timezone ?? 'Asia/Kolkata'
    const defaultCountryCode = defaultPhoneCountryCode(masjid.country)
    const phoneDraft = parsePhoneNumberDraft(masjid.phone, defaultCountryCode)
    const whatsappDraft = parsePhoneNumberDraft(masjid.whatsapp, defaultCountryCode)
    profilePhone = phoneDraft.nationalNumber
    profilePhoneCountryCode = phoneDraft.countryCode
    profileWhatsapp = whatsappDraft.nationalNumber
    profileWhatsappCountryCode = whatsappDraft.countryCode
    profileEmail = masjid.email ?? ''
    profileDescription = masjid.description ?? ''
    profileImageFile = null
    profileImageName = ''
  }

  function hasActiveEventPosts(): boolean {
    return (
      Array.isArray(masjidDetail?.events) &&
      masjidDetail.events.some((event: { status: string }) => event.status === 'active')
    )
  }

  function validateRegisterStep(step = registerStep) {
    registerIssue = ''
    if (step === 0 && (newName.trim().length < 3 || newName.trim().length > 200)) {
      registerIssue = 'Masjid name must be between 3 and 200 characters.'
    } else if (step === 0 && newDescription.trim().length > 1500) {
      registerIssue = 'Keep the introduction under 1,500 characters.'
    } else if (
      step === 1 &&
      (newCity.trim().length < 2 ||
        newCity.trim().length > 120 ||
        newAddress.trim().length < 5 ||
        newAddress.trim().length > 500)
    ) {
      registerIssue = 'Enter a city and street address with the required length.'
    } else if (
      step === 1 &&
      (!Number.isFinite(newLat) ||
        !Number.isFinite(newLng) ||
        newLat < -90 ||
        newLat > 90 ||
        newLng < -180 ||
        newLng > 180)
    ) {
      registerIssue = 'Choose a valid location on the map.'
    } else if (
      step === 2 &&
      (newPhone.length > 40 ||
        newWhatsapp.length > 40 ||
        newUpi.length > 120 ||
        newMasjidEmail.length > 255 ||
        (newMasjidEmail.trim() &&
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newMasjidEmail.trim())))
    ) {
      registerIssue = 'Check the contact details, email, or UPI ID and try again.'
    } else if (step === 2 && newPhone.trim() && !normalizePhoneNumber(newPhone, newPhoneCountryCode)) {
      registerIssue = 'Enter a valid phone number for the selected country.'
    } else if (
      step === 2 &&
      newWhatsapp.trim() &&
      !normalizePhoneNumber(newWhatsapp, newWhatsappCountryCode)
    ) {
      registerIssue = 'Enter a valid WhatsApp number for the selected country.'
    }
    if (registerIssue) errorMsg = registerIssue
    else errorMsg = ''
    return !registerIssue
  }

  function nextRegisterStep() {
    if (validateRegisterStep()) {
      statusMsg = ''
      registerStep = Math.min(registerStep + 1, registerSteps.length - 1)
    }
  }

  function previousRegisterStep() {
    errorMsg = ''
    registerIssue = ''
    registerStep = Math.max(0, registerStep - 1)
  }

  function clearRegistrationDraft() {
    newName = ''
    newCity = 'Bengaluru'
    newAddress = ''
    newLat = 12.9716
    newLng = 77.5946
    newPhone = ''
    newPhoneCountryCode = 'IN'
    newWhatsapp = ''
    newWhatsappCountryCode = 'IN'
    newMasjidEmail = ''
    newUpi = ''
    newDescription = ''
  }

  function startMasjidRegistration() {
    if (hasOwnedMasjid) {
      errorMsg =
        'Your account already owns a masjid. You can still volunteer with other masjids when their owners invite you.'
      statusMsg = ''
      return
    }
    statusMsg = ''
    errorMsg = ''
    registerIssue = ''
    if (registrationSummary) {
      clearRegistrationDraft()
      registerStep = 0
    }
    registrationSummary = null
    tab = 'register'
  }

  async function loadSession() {
    loading = true
    try {
      const res = await apiFetch<{
        user: UserInfo | null
        masjids: ManagedMasjid[]
        invitations: ManagerInvitation[]
      }>(
        '/v1/auth/me?audience=web',
      )
      user = res.data.user
      managed = res.data.masjids
      incomingInvitations = res.data.invitations
      if (!user) {
        managed = []
        incomingInvitations = []
        teamInvitations = []
        selectedMasjid = null
        masjidDetail = null
        inbox = []
        eventContributions = []
        docs = []
        registrationSummary = null
        return
      }
      if (managed.length === 0) {
        selectedMasjid = null
        teamInvitations = []
        masjidDetail = null
        inbox = []
        eventContributions = []
        docs = []
        vCaseStatus = 'submitted'
        tab = 'welcome'
        return
      }
      if (managed.some((masjid) => masjid.role === 'owner') && tab === 'register') {
        tab = 'inbox'
      }
      selectedMasjid =
        managed.find((m) => m.masjidId === selectedMasjid?.masjidId) ?? managed[0] ?? null
      if (selectedMasjid) {
        await loadMasjidWorkspace(selectedMasjid)
      }
    } finally {
      loading = false
    }
  }

  async function loadMasjidWorkspace(m: ManagedMasjid) {
    const [detailRes, claimsRes, docsRes, invitationsRes, contributionsRes] = await Promise.all([
      apiFetch<any>(`/v1/masjids/${m.slug}`),
      apiFetch<{ claims: InboxClaim[] }>(`/v1/masjids/${m.masjidId}/claims`),
      canManageMasjid(m.role)
        ? apiFetch<{ verificationCase: { status: string } | null; documents: typeof docs }>(
            `/v1/masjids/${m.masjidId}/documents`,
          )
        : Promise.resolve({ data: { verificationCase: null, documents: [] as typeof docs } }),
      m.role === 'owner'
        ? apiFetch<{ invitations: TeamInvitation[] }>(`/v1/masjids/${m.masjidId}/invitations`)
        : Promise.resolve({ data: { invitations: [] as TeamInvitation[] } }),
      !canManageMasjid(m.role)
        ? Promise.resolve({ data: { contributions: [] as EventContributionRow[] } })
        : apiFetch<{ contributions: EventContributionRow[] }>(
            `/v1/masjids/${m.masjidId}/event-contributions`,
          ),
    ])
    masjidDetail = detailRes.data
    syncProfileDraft()
    inbox = claimsRes.data.claims
    docs = docsRes.data.documents
    vCaseStatus = docsRes.data.verificationCase?.status ?? m.status
    teamInvitations = invitationsRes.data.invitations
    eventContributions = contributionsRes.data.contributions
  }

  async function selectManagedMasjid(masjidId: string) {
    const nextMasjid = managed.find((m) => m.masjidId === masjidId)
    if (!nextMasjid || nextMasjid.masjidId === selectedMasjid?.masjidId) return

    closeDocumentPreview()
    selectedMasjid = nextMasjid
    if (
      !canManageMasjid(nextMasjid.role) &&
      ['team', 'profile', 'fund', 'documents', 'prayers', 'payments'].includes(tab)
    ) {
      tab = 'inbox'
    }
    errorMsg = ''
    statusMsg = ''
    try {
      await loadMasjidWorkspace(nextMasjid)
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Could not load this masjid workspace.'
    }
  }

  async function acceptManagerInvitation(invitation: ManagerInvitation) {
    acceptingInvitationId = invitation.id
    errorMsg = ''
    statusMsg = ''
    try {
      const res = await apiFetch<{ masjidId: string }>(
        `/v1/masjid-invitations/${invitation.id}/accept`,
        { method: 'POST' },
      )
      statusMsg = `You are now a volunteer with ${invitation.name}.`
      tab = 'inbox'
      await loadSession()
      const acceptedMasjid = managed.find((masjid) => masjid.masjidId === res.data.masjidId)
      if (acceptedMasjid) {
        selectedMasjid = acceptedMasjid
        await loadMasjidWorkspace(acceptedMasjid)
      }
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Could not accept this invitation.'
    } finally {
      acceptingInvitationId = ''
    }
  }

  async function inviteManager(e: SubmitEvent) {
    e.preventDefault()
    if (!selectedMasjid || selectedMasjid.role !== 'owner') return

    invitationSubmitting = true
    errorMsg = ''
    statusMsg = ''
    try {
      const res = await apiFetch<{
        invitation: { id: string; email: string; status: string }
        emailSent: boolean
      }>(`/v1/masjids/${selectedMasjid.masjidId}/invitations`, {
        method: 'POST',
        body: JSON.stringify({ email: invitationEmail.trim() }),
      })
      invitationEmail = ''
      statusMsg = res.data.emailSent
        ? `Volunteer invitation sent to ${res.data.invitation.email}. They must sign in to their own account to accept.`
        : `Volunteer invitation saved for ${res.data.invitation.email}. Email delivery is unavailable, so share the dashboard link with them.`
      await loadMasjidWorkspace(selectedMasjid)
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Could not invite this account.'
    } finally {
      invitationSubmitting = false
    }
  }

  function handleDocFilePick(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return
    if (file.size < 1 || file.size > MAX_UPLOAD_SIZE_BYTES) {
      errorMsg = 'Choose a non-empty PDF, JPG, or PNG file up to 3 MB.'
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
    authSubmitting = true
    try {
      if (authMode === 'login') {
        await apiFetch('/v1/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password, audience: 'web' }),
        })
        resendAvailable = false
      } else {
        const phone = normalizePhoneNumber(authPhone, authPhoneCountryCode)
        if (!phone) throw new Error('Enter a valid phone number for the selected country.')
        const registered = await apiFetch<{ user: UserInfo; emailSent: boolean }>('/v1/auth/register', {
          method: 'POST',
      body: JSON.stringify({ email, password, name: fullName, phone, returnTo: '/dashboard' }),
        })
        statusMsg = registered.data.emailSent
          ? 'Account created. Check your email for a verification link before signing in.'
          : 'Account created, but we could not send the verification email yet. You can request another link below.'
        authMode = 'login'
        resendAvailable = !registered.data.emailSent
        password = ''
      }
      if (authMode === 'login') await loadSession()
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Authentication failed.'
      resendAvailable = Boolean(err instanceof ApiRequestError && err.code === 'EMAIL_NOT_VERIFIED')
    } finally {
      authSubmitting = false
    }
  }

  async function resendVerification() {
    resendSubmitting = true
    errorMsg = ''
    try {
      await apiFetch('/v1/auth/resend-verification', { method: 'POST', body: JSON.stringify({ email, returnTo: '/dashboard' }) })
      statusMsg = 'If this address is registered, a fresh verification link is on its way.'
      resendAvailable = false
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Could not resend verification.'
    } finally {
      resendSubmitting = false
    }
  }

  function fillDemoOwner() {
    if (!demoShortcuts) return
    authMode = 'login'
    accessPath = 'owner'
    email = demoShortcuts.owner.email
    password = demoShortcuts.owner.password
  }

  function fillDemoVolunteer() {
    if (!demoShortcuts) return
    authMode = 'login'
    accessPath = 'volunteer'
    email = demoShortcuts.volunteer.email
    password = demoShortcuts.volunteer.password
  }

  async function signOut() {
    closeDocumentPreview()
    await apiFetch('/v1/auth/logout?audience=web', { method: 'POST' })
    user = null
    managed = []
    incomingInvitations = []
    teamInvitations = []
    selectedMasjid = null
    masjidDetail = null
    inbox = []
    eventContributions = []
    docs = []
    vCaseStatus = 'submitted'
    registrationSummary = null
    registerStep = 0
    registerIssue = ''
    clearRegistrationDraft()
    errorMsg = ''
    statusMsg = ''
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

  async function reviewEventContribution(contributionId: string, decision: 'confirm' | 'reject') {
    if (reviewingContributionId) return
    errorMsg = ''
    statusMsg = ''
    reviewingContributionId = contributionId
    try {
      await apiFetch(`/v1/event-contributions/${contributionId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      })
      statusMsg =
        decision === 'confirm'
          ? 'Contribution confirmed. Public raised totals have been updated.'
          : 'Contribution rejected and removed from pending totals.'
      if (selectedMasjid) await loadMasjidWorkspace(selectedMasjid)
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Could not review this contribution.'
    } finally {
      reviewingContributionId = ''
    }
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

  async function archiveEvent(ev: { id: string; title: string }) {
    if (!selectedMasjid || !canManageMasjid(selectedMasjid.role)) return
    const confirmed = window.confirm(
      `Archive “${ev.title}”? It will disappear from public pages. Giving history will be kept, and its private image will no longer be served publicly.`,
    )
    if (!confirmed) return

    errorMsg = ''
    statusMsg = ''
    try {
      await apiFetch(`/v1/events/${ev.id}`, { method: 'DELETE' })
      if (editingEventId === ev.id) resetEventForm()
      statusMsg = 'Event archived from public pages. Giving history was preserved.'
      await loadMasjidWorkspace(selectedMasjid)
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Could not archive this event.'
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
      file.size > MAX_UPLOAD_SIZE_BYTES
    ) {
      errorMsg = 'Choose a non-empty JPG, PNG, or WebP image up to 3 MB.'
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
    if (!selectedMasjid || !masjidDetail || !canManageMasjid(selectedMasjid.role)) return
    errorMsg = ''
    statusMsg = ''
    try {
      await apiFetch(`/v1/masjids/${selectedMasjid.masjidId}/prayer-times`, {
        method: 'PATCH',
        body: JSON.stringify(masjidDetail.masjid.prayerTimes),
      })
      statusMsg = 'Prayer times updated.'
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Could not save prayer times.'
    }
  }

  async function saveMasjidProfile(e: SubmitEvent) {
    e.preventDefault()
    if (!selectedMasjid || !canManageMasjid(selectedMasjid.role)) return
    errorMsg = ''
    statusMsg = ''
    const phone = normalizePhoneNumber(profilePhone, profilePhoneCountryCode)
    const whatsapp = normalizePhoneNumber(profileWhatsapp, profileWhatsappCountryCode)
    if (profilePhone.trim() && !phone) {
      errorMsg = 'Enter a valid public phone number for the selected country.'
      return
    }
    if (profileWhatsapp.trim() && !whatsapp) {
      errorMsg = 'Enter a valid WhatsApp number for the selected country.'
      return
    }
    profileSaving = true
    try {
      const res = await apiFetch<{ verificationReviewRequired: boolean }>(
        `/v1/masjids/${selectedMasjid.masjidId}/profile`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: profileName.trim(),
            country: profileCountry.trim(),
            city: profileCity.trim(),
            address: profileAddress.trim(),
            lat: Number(profileLat),
            lng: Number(profileLng),
            timezone: profileTimezone.trim(),
            phone,
            whatsapp,
            email: profileEmail.trim() || null,
            description: profileDescription.trim() || null,
          }),
        },
      )
      statusMsg = res.data.verificationReviewRequired
        ? 'Profile saved and sent back for OMN review. Public contact and payment details are paused until approval.'
        : 'Masjid profile saved.'
      await loadSession()
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Could not save the masjid profile.'
    } finally {
      profileSaving = false
    }
  }

  function pickProfileImage(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size < 1 ||
      file.size > MAX_UPLOAD_SIZE_BYTES
    ) {
      errorMsg = 'Choose a non-empty JPG, PNG, or WebP image up to 3 MB.'
      input.value = ''
      profileImageFile = null
      profileImageName = ''
      return
    }
    errorMsg = ''
    profileImageFile = file
    profileImageName = file.name
  }

  async function uploadProfileImage() {
    if (!selectedMasjid || !profileImageFile || !canManageMasjid(selectedMasjid.role)) return
    errorMsg = ''
    statusMsg = ''
    profileImageSaving = true
    try {
      const form = new FormData()
      form.append('file', profileImageFile)
      await apiFetch(`/v1/masjids/${selectedMasjid.masjidId}/profile-image`, {
        method: 'POST',
        body: form,
      })
      profileImageFile = null
      profileImageName = ''
      const input = document.getElementById('profile-image') as HTMLInputElement | null
      if (input) input.value = ''
      statusMsg = 'Masjid profile image uploaded.'
      await loadMasjidWorkspace(selectedMasjid)
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Could not upload the profile image.'
    } finally {
      profileImageSaving = false
    }
  }

  async function removeProfileImage() {
    if (!selectedMasjid || !canManageMasjid(selectedMasjid.role)) return
    if (!window.confirm('Remove this profile image from the masjid page?')) return
    errorMsg = ''
    statusMsg = ''
    profileImageSaving = true
    try {
      await apiFetch(`/v1/masjids/${selectedMasjid.masjidId}/profile-image`, {
        method: 'DELETE',
      })
      statusMsg = 'Masjid profile image removed.'
      await loadMasjidWorkspace(selectedMasjid)
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Could not remove the profile image.'
    } finally {
      profileImageSaving = false
    }
  }

  async function submitPaymentMethod(e: SubmitEvent) {
    e.preventDefault()
    if (!selectedMasjid || !canManageMasjid(selectedMasjid.role)) return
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
    const invalidStep = [0, 1, 2].find((step) => !validateRegisterStep(step))
    if (invalidStep !== undefined) {
      registerStep = invalidStep
      return
    }
    const phone = normalizePhoneNumber(newPhone, newPhoneCountryCode)
    const whatsapp = normalizePhoneNumber(newWhatsapp, newWhatsappCountryCode)
    registering = true
    try {
      const res = await apiFetch<{
        masjid: { id: string; name: string; slug: string; city: string; status: string }
        verificationCase?: { status?: string; submittedAt?: string } | null
      }>(
        '/v1/masjids',
        {
          method: 'POST',
          body: JSON.stringify({
            name: newName.trim(),
            city: newCity.trim(),
            address: newAddress.trim(),
            lat: newLat,
            lng: newLng,
            phone: phone ?? undefined,
            whatsapp: whatsapp ?? undefined,
            email: newMasjidEmail.trim() || undefined,
            description: newDescription.trim() || undefined,
            upiId: newUpi.trim() || undefined,
          }),
        },
      )
      await loadSession()
      const refreshedMasjid = managed.find((m) => m.masjidId === res.data.masjid.id)
      if (!refreshedMasjid) {
        throw new Error('The masjid was created, but your owner access did not refresh. Reload the dashboard and check your masjid list.')
      }
      selectedMasjid = refreshedMasjid
      await loadMasjidWorkspace(refreshedMasjid)
      registrationSummary = {
        name: res.data.masjid.name,
        status: res.data.verificationCase?.status ?? res.data.masjid.status ?? 'submitted',
        submittedAt: res.data.verificationCase?.submittedAt
          ? new Date(res.data.verificationCase.submittedAt).toLocaleDateString()
          : new Date().toLocaleDateString(),
      }
      tab = 'documents'
      registerStep = 0
      statusMsg = `“${res.data.masjid.name}” is registered. Your membership workspace is ready; add real verification files in Documents.`
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not register masjid.'
      errorMsg = message
      if (err instanceof ApiRequestError && err.code === 'MASJID_OWNER_LIMIT') {
        tab = 'welcome'
      } else if (err instanceof ApiRequestError && err.code === 'DUPLICATE_MASJID') {
        registerStep = 1
        registerIssue = 'This location may already be registered. Check the map pin and address, then try again.'
      } else if (err instanceof ApiRequestError && err.code === 'VALIDATION_ERROR') {
        const fieldErrors =
          err.details && typeof err.details === 'object' && 'fieldErrors' in err.details
            ? (err.details as { fieldErrors?: Record<string, unknown> }).fieldErrors ?? {}
            : {}
        const fields = Object.keys(fieldErrors)
        if (fields.some((field) => ['name', 'description'].includes(field))) registerStep = 0
        else if (fields.some((field) => ['city', 'address', 'lat', 'lng'].includes(field))) registerStep = 1
        else if (fields.some((field) => ['phone', 'whatsapp', 'email', 'upiId'].includes(field))) registerStep = 2
        registerIssue = 'Some details need attention. Review this step and try again.'
      } else if (/location|coordinates|nearby|duplicate|already exists/i.test(message)) {
        registerStep = 1
        registerIssue = 'This location may already be registered. Check the map pin and address, then try again.'
      }
    } finally {
      registering = false
    }
  }

  onMount(loadSession)
</script>

<div class="container manager-workspace">
  <div class="manager-head" class:manager-auth-head={!loading && !user}>
    <div>
      <a href="/" class="workspace-identity" aria-label="Open the public Open Masjid Network site"><OmnLogo size={34} /><span><small>OPEN MASJID NETWORK</small><strong>MASJID WORKSPACE</strong></span></a>
      {#if user}
        <h1>Masjid workspace</h1>
        <p class="muted" style="margin-top: 4px;">
          Owners manage one masjid; volunteers can join multiple masjids by invitation.
        </p>
      {/if}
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
    <section class="manager-auth-stage" aria-labelledby="manager-auth-title">
      <div class="panel manager-auth-card">
        <div class="manager-auth-heading">
          <span class="manager-auth-kicker">{accessPath === 'owner' ? 'MASJID OWNER' : 'VOLUNTEER ACCESS'}</span>
          <h2 id="manager-auth-title">{authMode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
        </div>
        <p class="community-account-hint">Looking for My Giving or followed masjids? <a href="/account">Use your community account</a>.</p>
        <div class="journey-switcher" role="group" aria-label="Choose how you want to help">
          <button
            type="button"
            class="journey-option"
            data-testid="auth-path-owner"
            class:journey-option-active={accessPath === 'owner'}
            aria-pressed={accessPath === 'owner'}
            onclick={() => (accessPath = 'owner')}
          >
            <strong>Register a masjid</strong>
            <span>For the person responsible for one masjid.</span>
          </button>
          <button
            type="button"
            class="journey-option"
            data-testid="auth-path-volunteer"
            class:journey-option-active={accessPath === 'volunteer'}
            aria-pressed={accessPath === 'volunteer'}
            onclick={() => (accessPath = 'volunteer')}
          >
            <strong>Volunteer with a masjid</strong>
            <span>Join with an invitation from a masjid owner.</span>
          </button>
        </div>
        <div class="auth-mode-switcher">
          <button
            type="button"
            class="btn btn-sm"
            class:btn-primary={authMode === 'login'}
            data-testid="auth-mode-login"
            onclick={() => { authMode = 'login'; errorMsg = ''; resendAvailable = false }}
          >
            Sign in
          </button>
          <button
            type="button"
            class="btn btn-sm"
            class:btn-primary={authMode === 'register'}
            data-testid="auth-mode-register"
            onclick={() => { authMode = 'register'; errorMsg = ''; resendAvailable = false }}
          >
            Create account
          </button>
        </div>

        {#if demoShortcuts}
          <div class="auth-demo-shortcuts" aria-label="Demo accounts">
            <div class="auth-demo-heading">
              <strong>Try the demo</strong>
              <span>Public sample accounts. Click once to fill each login.</span>
            </div>
            <div class="auth-demo-options">
              <button type="button" class="auth-demo-option" onclick={fillDemoOwner}>
                <span><strong>Masjid owner</strong><small>{demoShortcuts.owner.email}</small></span>
                <span class="auth-demo-fill">Fill login</span>
              </button>
              <button type="button" class="auth-demo-option" onclick={fillDemoVolunteer}>
                <span><strong>Volunteer</strong><small>{demoShortcuts.volunteer.email}</small></span>
                <span class="auth-demo-fill">Fill login</span>
              </button>
            </div>
          </div>
        {/if}

        {#if errorMsg}
          <div class="notice" role="alert" data-testid="auth-error">
            <strong>[!]</strong>
            <span>{errorMsg}</span>
          </div>
        {/if}
        {#if statusMsg}<div class="notice notice-pine" role="status" aria-live="polite" data-testid="auth-status">{statusMsg}</div>{/if}

        <form onsubmit={handleAuth} class="manager-auth-form">
          {#if authMode === 'register'}
            <div class="field">
              <label class="label" for="reg-name">Full name</label>
              <input id="reg-name" data-testid="auth-name" class="input" bind:value={fullName} autocomplete="name" required />
            </div>
            <PhoneNumberField id="auth-phone" label="Mobile number" bind:number={authPhone} bind:countryCode={authPhoneCountryCode} />
          {/if}
          <div class="field">
            <label class="label" for="auth-email">Email</label>
            <input id="auth-email" data-testid="auth-email" class="input" type="email" bind:value={email} autocomplete="email" required />
          </div>
          <div class="field">
            <label class="label" for="auth-pass">Password</label>
            <div class="password-control"><input id="auth-pass" data-testid="auth-password" class="input" type={showAuthPassword ? 'text' : 'password'} bind:value={password} autocomplete={authMode === 'login' ? 'current-password' : 'new-password'} required /><button type="button" class="password-toggle" data-testid="auth-password-toggle" aria-label={showAuthPassword ? 'Hide password' : 'Show password'} aria-pressed={showAuthPassword} onclick={() => (showAuthPassword = !showAuthPassword)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="3" />{#if showAuthPassword}<path d="m4 4 16 16" />{/if}</svg></button></div>
          </div>
          {#if authMode === 'login'}<a class="auth-recovery" data-testid="forgot-password-link" href="/forgot-password?returnTo=%2Fdashboard">Forgot password?</a>{/if}
          <button type="submit" data-testid="auth-submit" class="btn btn-primary" disabled={authSubmitting}>
            {authSubmitting ? 'Please wait…' : authMode === 'login' ? 'Sign in to dashboard' : 'Create my account'}
          </button>
          {#if resendAvailable}<button type="button" class="btn" data-testid="resend-verification" onclick={resendVerification} disabled={resendSubmitting}>{resendSubmitting ? 'Sending…' : 'Resend verification email'}</button>{/if}
        </form>
      </div>
    </section>
  {:else}
    {#if statusMsg}
      <div class="notice notice-pine" role="status" aria-live="polite" style="margin-top: 16px;"><span>{statusMsg}</span></div>
    {/if}
    {#if errorMsg}
      <div class="notice" role="alert" style="margin-top: 16px;"><strong>[!]</strong><span>{errorMsg}</span></div>
    {/if}

    <div class="manager-layout" data-testid="manager-workspace-layout">
    <aside class="manager-rail" aria-label="Masjid operations navigation">
      <div class="rail-section-label">WORKSPACE</div>
      <nav class="tab-bar manager-nav" aria-label="Masjid workspace sections">
      <button type="button" class="btn btn-sm" data-testid="manager-nav-inbox" aria-current={tab === 'inbox' ? 'page' : undefined} class:btn-primary={tab === 'inbox'} onclick={() => (tab = 'inbox')}>
        Confirmations inbox ({inbox.filter((c) => c.status === 'paid' || c.status === 'pledged').length + eventContributions.filter((c) => c.status === 'pending').length})
      </button>
      {#if canManageMasjid(selectedMasjid?.role)}
        <button type="button" class="btn btn-sm" data-testid="manager-nav-fund" aria-current={tab === 'fund' ? 'page' : undefined} class:btn-primary={tab === 'fund'} onclick={() => (tab = 'fund')}>
          Needs, events &amp; fund
        </button>
        <button type="button" class="btn btn-sm" data-testid="manager-nav-profile" aria-current={tab === 'profile' ? 'page' : undefined} class:btn-primary={tab === 'profile'} onclick={() => (tab = 'profile')}>
          Masjid profile
        </button>
        <button type="button" class="btn btn-sm" data-testid="manager-nav-documents" aria-current={tab === 'documents' ? 'page' : undefined} class:btn-primary={tab === 'documents'} onclick={() => (tab = 'documents')}>
          Documents ({docs.length})
        </button>
        <button type="button" class="btn btn-sm" data-testid="manager-nav-prayers" aria-current={tab === 'prayers' ? 'page' : undefined} class:btn-primary={tab === 'prayers'} onclick={() => (tab = 'prayers')}>
          Prayer times
        </button>
        <button type="button" class="btn btn-sm" data-testid="manager-nav-payments" aria-current={tab === 'payments' ? 'page' : undefined} class:btn-primary={tab === 'payments'} onclick={() => (tab = 'payments')}>
          Payment methods
        </button>
      {/if}
      {#if selectedMasjid?.role === 'owner'}
        <button type="button" class="btn btn-sm" data-testid="manager-nav-team" aria-current={tab === 'team' ? 'page' : undefined} class:btn-primary={tab === 'team'} onclick={() => (tab = 'team')}>
          Volunteers
        </button>
      {/if}
      {#if !hasOwnedMasjid}
        <button type="button" class="btn btn-sm" data-testid="manager-nav-register" aria-current={tab === 'register' ? 'page' : undefined} class:btn-primary={tab === 'register'} onclick={startMasjidRegistration}>
          + Register a masjid
        </button>
      {/if}
      </nav>

      {#if selectedMasjid}
        <section class="selected-context" data-testid="manager-selected-context" aria-label="Active masjid context">
          <span class="rail-section-label">ACTIVE MASJID</span>
          <strong>{selectedMasjid.name}</strong>
          <span>{selectedMasjid.city}</span>
          <div class="context-badges">
            <span class="badge" class:badge-verified={selectedMasjid.status === 'verified'}>{selectedMasjid.status}</span>
            <span class="badge">{membershipRoleLabel(selectedMasjid.role)}</span>
          </div>
          {#if masjidDetail?.paymentsPausedForReview}
            <p class="context-alert">Payments paused for review</p>
          {/if}
        </section>
      {/if}
    {#if managed.length > 0}
      <section class="panel managed-masjids" aria-labelledby="managed-masjids-title">
        <div class="managed-masjids-heading">
          <div>
            <h2 id="managed-masjids-title">Masjids you manage</h2>
            <p class="muted">{managed.length} {managed.length === 1 ? 'masjid' : 'masjids'} linked to your account</p>
          </div>
        </div>
        <ul>
          {#each managed as masjid (masjid.masjidId)}
            <li class:active={selectedMasjid?.masjidId === masjid.masjidId}>
              <div>
                <strong>{masjid.name}</strong>
                <span class="muted">{masjid.city} · {membershipRoleLabel(masjid.role)}</span>
              </div>
              <button
                type="button"
                class="btn btn-sm"
                class:btn-primary={selectedMasjid?.masjidId === masjid.masjidId}
                aria-current={selectedMasjid?.masjidId === masjid.masjidId ? 'page' : undefined}
                onclick={() => selectManagedMasjid(masjid.masjidId)}
              >
                {selectedMasjid?.masjidId === masjid.masjidId ? 'Selected' : 'Open workspace'}
              </button>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
    </aside>
    <section class="manager-main" aria-label="Masjid owner and volunteer workspace">

    {#if incomingInvitations.length > 0}
      <section class="panel invitation-inbox" aria-labelledby="manager-invitations-title">
        <h2 id="manager-invitations-title">Volunteer invitations</h2>
        <p class="muted">Accept with your personal account. Each invitation applies only to the masjid shown, and you can join multiple masjids.</p>
        <ul>
          {#each incomingInvitations as invitation (invitation.id)}
            <li>
              <div>
                <strong>{invitation.name}</strong>
                <span class="muted">{invitation.city} · Invited {new Date(invitation.invitedAt).toLocaleDateString()}</span>
              </div>
              <button
                type="button"
                class="btn btn-primary btn-sm"
                disabled={acceptingInvitationId === invitation.id}
                onclick={() => acceptManagerInvitation(invitation)}
              >
                {acceptingInvitationId === invitation.id ? 'Accepting…' : 'Accept invitation'}
              </button>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    {#if tab === 'welcome'}
      <section class="panel participation-panel" aria-labelledby="participation-title">
        <p class="eyebrow">Choose how to help</p>
        <h2 id="participation-title">Register one masjid or volunteer with several</h2>
        <p class="muted">Every person uses their own OMN account. Owners register one masjid; volunteers join when each masjid owner sends an invitation.</p>
        <div class="participation-options">
          <article class="participation-option">
            <span class="badge">Owner</span>
            <h3>Register a masjid</h3>
            <p class="muted">Use this path if you are responsible for a masjid. An account can register one masjid.</p>
            {#if !hasOwnedMasjid}
              <button type="button" class="btn btn-primary" onclick={startMasjidRegistration}>
                Start masjid registration
              </button>
            {:else}
              <p class="muted">This account already owns a masjid. You can still volunteer with other masjids.</p>
            {/if}
          </article>
          <article class="participation-option">
            <span class="badge">Volunteer</span>
            <h3>Help manage a masjid</h3>
            <p class="muted">Ask each masjid owner to invite the email on this account. Accept invitations here; one account can join multiple masjids.</p>
            {#if incomingInvitations.length === 0}
              <span class="invitation-waiting">No invitations yet</span>
            {/if}
          </article>
        </div>
      </section>
    {/if}

    {#if selectedMasjid && tab !== 'register'}
      <div class="selected-masjid-bar" data-testid="manager-masjid-context">
        <div>
          <strong>{selectedMasjid.name}</strong>
          <span class="badge" class:badge-verified={selectedMasjid.status === 'verified'} style="margin-left: 8px;">
            {selectedMasjid.status}
          </span>
            <span class="badge">{membershipRoleLabel(selectedMasjid.role)}</span>
        </div>
        <a href="/masjid/{selectedMasjid.slug}" class="btn btn-sm">View public profile</a>
      </div>
    {/if}

    {#if tab === 'profile' && masjidDetail && selectedMasjid && canManageMasjid(selectedMasjid.role)}
      <section class="manager-profile" aria-labelledby="profile-settings-title">
        <header class="profile-settings-head">
          <div>
            <p class="eyebrow">Public masjid page</p>
            <h2 id="profile-settings-title">Profile details</h2>
            <p class="muted">Keep your public information and map pin current.</p>
          </div>
          <div class="profile-status">
            <span class="badge" class:badge-verified={selectedMasjid.status === 'verified'}>{selectedMasjid.status}</span>
            <a class="btn btn-sm" href="/masjid/{selectedMasjid.slug}">View public profile</a>
          </div>
        </header>

        <div class="notice profile-review-notice">
          <strong>Review safeguard</strong>
          <span>Changing the masjid identity, address, map pin, time zone, or public contact details sends the profile back to OMN review. Public contact and payment instructions pause until staff approve the updated details. Description and prayer-time edits do not trigger re-review.</span>
        </div>

        <form onsubmit={saveMasjidProfile} class="panel profile-edit-form">
          <div class="profile-edit-grid">
            <div class="profile-edit-fields">
              <div class="field">
                <label class="label" for="profile-name">Masjid name</label>
                <input id="profile-name" class="input" bind:value={profileName} minlength="3" maxlength="200" required />
              </div>
              <div class="contact-grid">
                <div class="field">
                  <label class="label" for="profile-country">Country</label>
                  <input id="profile-country" class="input" bind:value={profileCountry} minlength="2" maxlength="80" required />
                </div>
                <div class="field">
                  <label class="label" for="profile-city">City</label>
                  <input id="profile-city" class="input" bind:value={profileCity} minlength="2" maxlength="120" required />
                </div>
              </div>
              <div class="field">
                <label class="label" for="profile-timezone">Time zone</label>
                <input id="profile-timezone" class="input" bind:value={profileTimezone} maxlength="64" required placeholder="Asia/Kolkata" />
                <span class="muted">Use an IANA time zone, such as Asia/Kolkata.</span>
              </div>
              <div class="field">
                <label class="label" for="profile-address">Street address</label>
                <textarea id="profile-address" class="textarea" bind:value={profileAddress} minlength="5" maxlength="500" required></textarea>
              </div>
              <div class="contact-grid">
                <PhoneNumberField
                  id="profile-phone"
                  label="Public phone"
                  bind:number={profilePhone}
                  bind:countryCode={profilePhoneCountryCode}
                />
                <PhoneNumberField
                  id="profile-whatsapp"
                  label="WhatsApp"
                  bind:number={profileWhatsapp}
                  bind:countryCode={profileWhatsappCountryCode}
                />
              </div>
              <div class="field">
                <label class="label" for="profile-email">Masjid email</label>
                <input id="profile-email" class="input" type="email" bind:value={profileEmail} maxlength="255" />
              </div>
              <div class="field">
                <label class="label" for="profile-description">About the masjid</label>
                <textarea id="profile-description" class="textarea" bind:value={profileDescription} maxlength="1500" placeholder="A short introduction to the masjid and its community"></textarea>
              </div>
            </div>

            <div class="profile-location">
              <h3>Map pin</h3>
              <p class="muted">Drag the pin or click the map to update the public location.</p>
              <OsmMap
                picker={true}
                center={[Number(profileLat), Number(profileLng)]}
                zoom={14}
                height="300px"
                onPick={(coords) => {
                  profileLat = coords.lat
                  profileLng = coords.lng
                }}
              />
              <div class="contact-grid profile-coordinates">
                <div class="field">
                  <label class="label" for="profile-lat">Latitude</label>
                  <input id="profile-lat" class="input num" type="number" min="-90" max="90" step="any" bind:value={profileLat} required />
                </div>
                <div class="field">
                  <label class="label" for="profile-lng">Longitude</label>
                  <input id="profile-lng" class="input num" type="number" min="-180" max="180" step="any" bind:value={profileLng} required />
                </div>
              </div>
            </div>
          </div>
          <div class="profile-form-actions">
            <span class="muted">Your slug and event links stay unchanged when you edit the name or city.</span>
            <button type="submit" class="btn btn-primary" disabled={profileSaving}>
              {profileSaving ? 'Saving profile…' : 'Save profile details'}
            </button>
          </div>
        </form>

        <section class="panel profile-image-panel" aria-labelledby="profile-image-title">
          <div>
            <h3 id="profile-image-title">Profile image</h3>
            <p class="muted">Upload a JPG, PNG, or WebP image up to 3 MB. OMN stores it privately and serves it only through the masjid profile image route.</p>
          </div>
          {#if masjidDetail.masjid.imageUrl}
            <img class="profile-image-preview" src={masjidDetail.masjid.imageUrl} alt="Current masjid profile" />
          {/if}
          <div class="profile-image-controls">
            <div class="field">
              <label class="label" for="profile-image">Choose an image</label>
              <input id="profile-image" class="input" type="file" accept="image/jpeg,image/png,image/webp" onchange={pickProfileImage} />
            </div>
            {#if profileImageName}<p class="muted" data-testid="profile-image-selected">Selected: {profileImageName}</p>{/if}
            <div class="form-actions">
              <button type="button" class="btn btn-primary" onclick={uploadProfileImage} disabled={!profileImageFile || profileImageSaving}>
                {profileImageSaving ? 'Uploading…' : 'Upload profile image'}
              </button>
              {#if masjidDetail.masjid.imageUrl}
                <button type="button" class="btn" onclick={removeProfileImage} disabled={profileImageSaving}>
                  Remove image
                </button>
              {/if}
            </div>
          </div>
        </section>
      </section>
    {:else if tab === 'inbox'}
      <h2 style="margin-bottom: 12px;">Confirmations inbox</h2>
      <p class="muted" style="font-size: 14px; margin-bottom: 16px;">
        Confirm reported transfers before they count as received. Ramadan night claims remain listed below.
      </p>
      {#if eventContributions.length > 0}
        <h3 style="margin-bottom: 10px;">Event and fundraiser transfers</h3>
        <div class="table-card">
          <table class="omn-table manager-transfers-table">
            <thead>
              <tr>
                <th>Event</th>
                <th>Contributor</th>
                <th>Amount</th>
                <th>Payment method</th>
                <th>Transfer reference</th>
                <th>Status</th>
                <th style="text-align: right;">Action</th>
              </tr>
            </thead>
            {#each eventContributionGroups as group (group.key)}
              <tbody>
                <tr class="table-group-heading" data-testid="manager-event-contribution-group-{group.key}">
                  <th scope="rowgroup" colspan="7">
                    <div><span>{group.label}</span><span class="table-group-count">{group.rows.length}</span></div>
                  </th>
                </tr>
                {#each group.rows as contribution (contribution.id)}
                  <tr data-testid="manager-event-contribution-{contribution.id}">
                    <td>{contribution.eventTitle}</td>
                    <td>{contribution.donorName}</td>
                    <td class="num">{formatMoney(contribution.amountMinor, contribution.currency)}</td>
                    <td>{contribution.paymentMethodLabel}</td>
                    <td class="num">{contribution.paymentRef}</td>
                    <td>
                      <span class="badge" class:badge-verified={contribution.status === 'confirmed'}>
                        {contribution.status === 'pending' ? 'Awaiting confirmation' : contribution.status}
                      </span>
                    </td>
                    <td style="text-align: right;">
                      {#if contribution.status === 'pending'}
                        <div class="table-actions">
                          <button
                            type="button"
                            class="btn btn-primary btn-sm"
                            data-testid="confirm-event-contribution-{contribution.id}"
                            disabled={reviewingContributionId === contribution.id}
                            onclick={() => reviewEventContribution(contribution.id, 'confirm')}
                          >
                            Confirm receipt
                          </button>
                          <button
                            type="button"
                            class="btn btn-sm"
                            data-testid="reject-event-contribution-{contribution.id}"
                            disabled={reviewingContributionId === contribution.id}
                            onclick={() => reviewEventContribution(contribution.id, 'reject')}
                          >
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
      {/if}

      {#if inbox.length > 0}
        <h3 style="margin: 20px 0 10px;">Ramadan night claims</h3>
        <div class="table-card">
        <table class="omn-table manager-claims-table">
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
          {#each claimGroups as group (group.key)}
            <tbody>
              <tr class="table-group-heading" data-testid="manager-claim-group-{group.key}">
                <th scope="rowgroup" colspan="6">
                  <div><span>{group.label}</span><span class="table-group-count">{group.rows.length}</span></div>
                </th>
              </tr>
              {#each group.rows as cl (cl.id)}
                <tr data-testid="manager-claim-{cl.id}">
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
                      <div class="table-actions">
                        <button type="button" class="btn btn-primary btn-sm" data-testid="confirm-claim-{cl.id}" onclick={() => confirmClaim(cl.id)}>
                          Confirm
                        </button>
                        <button type="button" class="btn btn-sm" data-testid="cancel-claim-{cl.id}" onclick={() => cancelClaim(cl.id)}>
                          Cancel
                        </button>
                      </div>
                    {:else}
                      <span class="muted">Done</span>
                    {/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          {/each}
        </table>
        </div>
      {/if}
      {#if inbox.length === 0 && eventContributions.length === 0}
        <div class="panel"><p class="muted">No contributions to review yet.</p></div>
      {/if}
    {:else if tab === 'team'}
      {#if selectedMasjid?.role === 'owner'}
        <div class="two-col team-panel">
          <form class="panel team-invite-form" onsubmit={inviteManager}>
            <h2>Invite a volunteer</h2>
            <p class="muted">Invite someone with an existing OMN account. They accept while signed in; no password is shared or created. Volunteers can help more than one masjid.</p>
            <div class="field">
              <label class="label" for="manager-invite-email">Account email</label>
              <input
                id="manager-invite-email"
                class="input"
                type="email"
                bind:value={invitationEmail}
                autocomplete="email"
                required
                maxlength="255"
                placeholder="volunteer@example.com"
              />
            </div>
            <button type="submit" class="btn btn-primary" disabled={invitationSubmitting || !invitationEmail.trim()}>
              {invitationSubmitting ? 'Sending invitation…' : 'Invite volunteer'}
            </button>
          </form>
          <section class="panel team-invitations" aria-labelledby="pending-team-invitations-title">
            <h2 id="pending-team-invitations-title">Pending invitations</h2>
            {#if teamInvitations.length === 0}
              <p class="muted">No pending volunteer invitations for {selectedMasjid.name}.</p>
            {:else}
              <ul>
                {#each teamInvitations as invitation (invitation.id)}
                  <li>
                    <div>
                      <strong>{invitation.name}</strong>
                      <span class="muted">{invitation.email} · Invited {new Date(invitation.createdAt).toLocaleDateString()}</span>
                    </div>
                    <span class="badge">Pending</span>
                  </li>
                {/each}
              </ul>
            {/if}
          </section>
        </div>
      {/if}
    {:else if tab === 'fund'}
      <div class="two-col">
        <div>
          <h2 style="margin-bottom: 12px;">Edit daily targets</h2>
          {#if masjidDetail?.nightStrip?.days}
            <div class="table-card" style="max-height: 480px; overflow: auto; border: 1px solid var(--line);">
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
            <h3 id="your-posts-title">Your events and needs</h3>
            {#if !hasActiveEventPosts()}
              <p class="muted" style="margin-top: 8px;">Your masjid has no active posts yet.</p>
            {:else}
              <p class="muted">Archive a post to remove it from public pages. Its giving history stays in your records.</p>
            {/if}
            {#if eventPostGroups.length === 0}
              <p class="muted" style="margin-top: 8px;">No posts recorded for this masjid yet.</p>
            {:else}
              <div class="table-card">
              <table class="omn-table manager-events-table">
                  <thead>
                    <tr><th>Post</th><th>Category</th><th>Status</th><th>Actions</th></tr>
                  </thead>
                  {#each eventPostGroups as group (group.key)}
                    <tbody>
                      <tr class="table-group-heading" data-testid="manager-post-group-{group.key}">
                        <th scope="rowgroup" colspan="4">
                          <div><span>{group.label}</span><span class="table-group-count">{group.rows.length}</span></div>
                        </th>
                      </tr>
                      {#each group.rows as ev (ev.id)}
                        <tr data-testid="manager-post-{ev.id}">
                          <td><strong>{ev.title}</strong></td>
                          <td>{ev.type.replaceAll('_', ' ')}</td>
                          <td>
                            <span class="badge" class:badge-verified={ev.status === 'active'}>
                              {ev.status === 'active' ? 'Public' : 'Archived'}
                            </span>
                          </td>
                          <td>
                            {#if ev.status === 'active'}
                              <div class="table-actions">
                                <button type="button" class="btn btn-sm" data-testid="edit-post-{ev.id}" onclick={() => editEvent(ev)}>Edit post</button>
                                <button type="button" class="btn btn-sm btn-danger" data-testid="archive-post-{ev.id}" onclick={() => archiveEvent(ev)}>Archive</button>
                              </div>
                            {:else}
                              <span class="muted">History retained</span>
                            {/if}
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
            <label class="label" for="ev-image">Post image (optional, JPG, PNG, or WebP up to 3 MB)</label>
            <input id="ev-image" class="input" type="file" accept="image/jpeg,image/png,image/webp" onchange={pickEventImage} />
          </div>
          {#if editingEventId && currentEventImageUrl && !removeEventImage && !eventImage}
            <div class="current-image"><img src={currentEventImageUrl} alt="Current post artwork" /><span class="muted">Current image. Choosing a file replaces it.</span></div>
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
          <div class="case-summary documents-summary" aria-live="polite">
            <div class="case-summary-top">
              <div>
                <p class="eyebrow">{registrationSummary ? 'Your new verification case' : 'Current verification case'}</p>
                <h3>{registrationSummary?.name ?? selectedMasjid?.name ?? 'Masjid verification'}</h3>
                {#if registrationSummary}<small class="muted">Submitted {registrationSummary.submittedAt}</small>{/if}
              </div>
              <span class="badge" class:badge-verified={vCaseStatus === 'approved'}>{vCaseStatus || registrationSummary?.status || 'submitted'}</span>
            </div>
            {#if vCaseStatus === 'needs_info'}
              <p class="review-next-step">A reviewer requested more information. Contact OMN for the specific request, then add or replace the relevant files below.</p>
            {:else if vCaseStatus === 'approved'}
              <p>Your verification case is approved. Keep these files current if the masjid’s registration or payment details change.</p>
            {:else if vCaseStatus === 'rejected'}
              <p>The case was not approved. Contact OMN for the next steps before submitting updated files.</p>
            {:else}
              <p>Your registration is in the review queue. You can add supporting files while staff checks the details.</p>
            {/if}
            {#if registrationSummary}
              <p>Registration details submitted: masjid name, street address and map pin, contact information{newUpi ? ', and a UPI ID' : ''}.</p>
            {/if}
            {#if vCaseStatus !== 'approved'}
              <div class="recommended-docs">
                <strong>Helpful files for review</strong>
                <span>Trust or registration certificate</span><span>Recent utility bill showing the address</span><span>Committee identification or bank proof, where relevant</span>
              </div>
              <p class="muted">These are recommendations, not a fixed mandatory checklist. Ask your reviewer for any case-specific requirements.</p>
            {/if}
          </div>
          <p class="muted" style="font-size: 14px; margin-bottom: 14px;">
            Private and visible to this masjid's owners and volunteers and OMN staff reviewers. Upload updated certificates or utility bills anytime.
          </p>
          {#if docs.length === 0}
            <div class="panel"><p class="muted">No documents uploaded yet.</p></div>
          {:else}
            <div class="table-card">
            <table class="omn-table manager-documents-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>File</th>
                  <th>Size</th>
                  <th style="text-align: right;">Actions</th>
                </tr>
              </thead>
              {#each documentGroups as group (group.key)}
                <tbody>
                  <tr class="table-group-heading" data-testid="manager-document-group-{group.key}">
                    <th scope="rowgroup" colspan="4">
                      <div><span>{group.label}</span><span class="table-group-count">{group.rows.length}</span></div>
                    </th>
                  </tr>
                  {#each group.rows as doc (doc.id)}
                    <tr data-testid="manager-document-{doc.id}">
                      <td><span class="badge">{doc.docType.replace('_', ' ')}</span></td>
                      <td>{doc.fileName}</td>
                      <td class="num muted">{Math.max(1, Math.round(doc.sizeBytes / 1024))} KB</td>
                      <td>
                        <div class="table-actions">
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
                            data-testid="replace-document-{doc.id}"
                            onclick={() => {
                              replaceDocId = doc.id
                              newDocType = doc.docType as typeof newDocType
                            }}
                          >
                            Replace
                          </button>
                          <button type="button" class="btn btn-sm" data-testid="remove-document-{doc.id}" onclick={() => removeDocument(doc.id)}>
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  {/each}
                </tbody>
              {/each}
            </table>
            </div>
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
            <label class="label" for="doc-file">Choose PDF, JPG, or PNG (max 3 MB)</label>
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
        <div class="table-card">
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
            <tr>
              <td>Jummah</td>
              <td><input class="input num" aria-label="Jummah khutbah time" bind:value={masjidDetail.masjid.prayerTimes.jummah.khutbah} /></td>
              <td><input class="input num" aria-label="Jummah jamaat time" bind:value={masjidDetail.masjid.prayerTimes.jummah.jamaat} /></td>
            </tr>
          </tbody>
        </table>
        </div>
        <div class="field" style="margin-bottom: 16px;">
          <label class="label" for="prayer-method">Prayer time source or note</label>
          <input id="prayer-method" class="input" bind:value={masjidDetail.masjid.prayerTimes.method} maxlength="160" placeholder="e.g. Local masjid timetable" />
        </div>
        <button type="submit" class="btn btn-primary">Save prayer times</button>
      </form>
    {:else if tab === 'payments' && masjidDetail}
      <div class="two-col">
        <div>
          <h2 style="margin-bottom: 12px;">Configured payment methods</h2>
          {#if masjidDetail.paymentsPausedForReview}
            <div class="notice" style="margin-bottom: 12px;">
              <strong>Payments paused</strong>
              <span>Public payment instructions are hidden until OMN staff finish the pending profile or payment review.</span>
            </div>
          {/if}
          <div class="table-card">
          <table class="omn-table manager-payment-methods-table">
            <thead>
              <tr>
                <th>Label</th>
                <th>Type</th>
                <th>Details</th>
                <th>Status</th>
              </tr>
            </thead>
            {#each paymentMethodGroups as group (group.key)}
              <tbody>
                <tr class="table-group-heading" data-testid="manager-payment-group-{group.key}">
                  <th scope="rowgroup" colspan="4">
                    <div><span>{group.label}</span><span class="table-group-count">{group.rows.length}</span></div>
                  </th>
                </tr>
                {#each group.rows as pm (pm.id)}
                  <tr data-testid="manager-payment-method-{pm.id}">
                    <td>{pm.label}</td>
                    <td>{pm.type}</td>
                    <td class="num">{pm.details.upiId || pm.details.accountNumber || pm.details.paymentUrl || '—'}</td>
                    <td><span class="badge" class:badge-verified={pm.status === 'verified'}>{pm.status}</span></td>
                  </tr>
                {/each}
              </tbody>
            {/each}
          </table>
          </div>
          {#if masjidDetail.paymentMethods.length === 0}
            <p class="muted" style="margin-top: 10px;">No payment methods are currently listed for this masjid.</p>
          {/if}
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
      <section class="registration" aria-labelledby="register-title">
        <header class="registration-head">
          <div>
            <h2 id="register-title">Register a masjid</h2>
            <p class="muted register-lede">Tell us where the masjid is and how a reviewer can reach you. You can add supporting files once the case is created.</p>
          </div>
          <div class="owner-note"><strong>Personal account</strong><span>This registration belongs to {user.email}. Never share a masjid password; each owner and volunteer uses their own account.</span></div>
        </header>

        <nav class="stepper" aria-label="Registration steps">
          {#each registerSteps as stepName, index}
            <div class="step-item" class:step-active={registerStep === index} class:step-done={registerStep > index} aria-current={registerStep === index ? 'step' : undefined}>
              <span class="step-number">{registerStep > index ? 'OK' : `0${index + 1}`}</span>
              <span>{stepName}</span>
            </div>
          {/each}
        </nav>

        {#if registerIssue}
          <div class="notice" role="alert"><strong>Review this step</strong><span>{registerIssue}</span></div>
        {/if}
        {#if registrationSummary}
          <div class="case-summary">
            <div class="case-summary-top"><div><p class="eyebrow">Registration submitted · {registrationSummary.submittedAt}</p><h3>{registrationSummary.name}</h3></div><span class="badge">{registrationSummary.status}</span></div>
            <p>Submitted: masjid name, address and map pin, masjid contact details{newUpi ? ', and a UPI ID' : ''}.</p>
            <div class="recommended-docs">
              <strong>Useful documents to add for review</strong>
              <span>Trust or registration certificate</span><span>Recent utility bill for the address</span><span>Committee identification or bank proof, where applicable</span>
            </div>
            <p class="muted">These are recommendations to help reviewers understand the case; the system does not require a fixed document set. Upload genuine files only.</p>
          </div>
        {/if}

        <form onsubmit={registerMasjid} class="registration-form">
          {#if registerStep === 0}
            <div class="registration-stage">
              <div class="stage-title"><span class="eyebrow">01 / Identity</span><h3>Which masjid are you registering?</h3><p class="muted">Start with the name people in the community recognize.</p></div>
              <div class="field"><label class="label" for="m-name">Masjid name</label><input id="m-name" class="input" bind:value={newName} autocomplete="organization" required placeholder="e.g. Masjid Al Noor" /></div>
              <div class="field"><label class="label" for="m-description">A short introduction <span class="muted">(optional)</span></label><textarea id="m-description" class="textarea" bind:value={newDescription} placeholder="A sentence about the masjid and its community"></textarea></div>
            </div>
          {:else if registerStep === 1}
            <div class="registration-stage">
              <div class="stage-title"><span class="eyebrow">02 / Place</span><h3>Set the address and map pin</h3><p class="muted">Drag the pin or click the map to mark the entrance or main building.</p></div>
              <div class="field"><label class="label" for="m-city">City</label><input id="m-city" class="input" bind:value={newCity} autocomplete="address-level2" required /></div>
              <div class="field"><label class="label" for="m-addr">Full street address</label><textarea id="m-addr" class="textarea" bind:value={newAddress} autocomplete="street-address" required placeholder="Street, neighbourhood, postal code"></textarea></div>
              <div class="location-picker">
                <OsmMap picker={true} center={[newLat, newLng]} zoom={12} height="340px" onPick={(c) => { newLat = c.lat; newLng = c.lng }} />
                <p class="num muted coordinate-line">Selected pin · {newLat}, {newLng}</p>
              </div>
            </div>
          {:else if registerStep === 2}
            <div class="registration-stage">
              <div class="stage-title"><span class="eyebrow">03 / Reachability</span><h3>How can a reviewer contact you?</h3><p class="muted">Add any masjid contact details you have. Your OMN account remains separate from the masjid’s contact information.</p></div>
              <div class="contact-grid">
                <PhoneNumberField
                  id="m-phone"
                  label="Phone"
                  bind:number={newPhone}
                  bind:countryCode={newPhoneCountryCode}
                  placeholder="Enter masjid phone"
                />
                <PhoneNumberField
                  id="m-wa"
                  label="WhatsApp (optional)"
                  bind:number={newWhatsapp}
                  bind:countryCode={newWhatsappCountryCode}
                  placeholder="Enter WhatsApp number"
                />
              </div>
              <div class="field"><label class="label" for="m-email">Masjid email <span class="muted">(optional)</span></label><input id="m-email" class="input" type="email" bind:value={newMasjidEmail} placeholder="office@masjid.org"></div>
              <div class="field"><label class="label" for="m-upi">Trust UPI ID <span class="muted">(optional)</span></label><input id="m-upi" class="input" bind:value={newUpi} placeholder="trust@bank"></div>
              <div class="notice"><strong>Keep contact details private</strong><span>Your OMN account stays separate from masjid contact details. Phone and WhatsApp remain private until staff verify the masjid, and numbers are saved with the selected country calling code.</span></div>
            </div>
          {:else}
            <div class="registration-stage">
              <div class="stage-title"><span class="eyebrow">04 / Final check</span><h3>Review before submitting</h3><p class="muted">You can go back to change any detail. The case is created under your personal OMN account.</p></div>
              <dl class="review-list">
                <div><dt>Masjid</dt><dd>{newName || 'Not provided'}{#if newDescription}<small>{newDescription}</small>{/if}</dd></div>
                <div><dt>Address</dt><dd>{newAddress || 'Not provided'}, {newCity || 'City not provided'}<small>Map pin: {newLat}, {newLng}</small></dd></div>
                <div>
                  <dt>Contact</dt>
                  <dd>
                    {newPhone
                      ? normalizePhoneNumber(newPhone, newPhoneCountryCode) ?? newPhone
                      : newWhatsapp
                        ? normalizePhoneNumber(newWhatsapp, newWhatsappCountryCode) ?? newWhatsapp
                        : 'No phone number provided'}
                    {#if newWhatsapp}<small>WhatsApp: {normalizePhoneNumber(newWhatsapp, newWhatsappCountryCode) ?? newWhatsapp}</small>{/if}
                    {#if newMasjidEmail}<small>Masjid email: {newMasjidEmail}</small>{:else}<small>Owner email for follow-up: {user.email}</small>{/if}
                  </dd>
                </div>
                <div><dt>Payment detail</dt><dd>{newUpi || 'Not added'}</dd></div>
              </dl>
              <div class="notice"><strong>What happens next</strong><span>We create a verification case for staff review. Then add real supporting files in Documents. Suggested files can help, but no fixed document set is enforced.</span></div>
            </div>
          {/if}

          <div class="wizard-actions">
            {#if registerStep > 0}<button type="button" class="btn" onclick={previousRegisterStep} disabled={registering}>Back</button>{:else}<span class="muted wizard-hint">Your entries stay here if a step needs attention.</span>{/if}
            {#if registerStep < registerSteps.length - 1}
              <button type="button" class="btn btn-primary" onclick={nextRegisterStep}>Continue to {registerSteps[registerStep + 1]}</button>
            {:else}
              <button type="submit" class="btn btn-primary" disabled={registering}>{registering ? 'Submitting registration…' : 'Submit registration'}</button>
            {/if}
          </div>
        </form>
      </section>
    {/if}
    </section>
    </div>
  {/if}
</div>

<style>
  .journey-switcher {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    margin-bottom: 16px;
  }
  .journey-option {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 5px;
    min-width: 0;
    min-height: 82px;
    padding: 12px;
    border: 1px solid var(--color-rule);
    border-radius: 12px;
    background: var(--color-surface);
    color: var(--color-ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .journey-option strong { color: var(--color-forest); font-size: 14px; }
  .journey-option span { color: var(--color-muted); font-size: 12px; line-height: 1.4; }
  .journey-option:hover, .journey-option-active {
    border-color: var(--color-lime-line);
    background: var(--color-lime-soft);
  }
  .journey-option:focus-visible { outline: 3px solid var(--color-accent); outline-offset: 2px; }
  .participation-panel { display: flex; flex-direction: column; gap: 12px; }
  .participation-panel h2 { color: var(--color-forest); }
  .participation-options {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
    margin-top: 4px;
  }
  .participation-option {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    min-width: 0;
    padding: 18px;
    border: 1px solid var(--color-rule);
    border-radius: 14px;
    background: var(--color-paper);
  }
  .participation-option h3 { margin: 0; color: var(--color-forest); }
  .participation-option p { margin: 0; }
  .participation-option .btn { margin-top: auto; }
  .invitation-waiting {
    padding: 6px 10px;
    border: 1px solid var(--color-rule);
    border-radius: 999px;
    color: var(--color-muted);
    font-size: 12px;
  }
  .manager-workspace {
    max-width: 1440px;
    padding-top: 34px;
    padding-bottom: 72px;
    color: var(--color-ink-2);
  }
  .manager-head {
    display:flex; align-items:center; justify-content:space-between; gap:20px;
    flex-wrap:wrap; padding:22px 26px; border:1px solid var(--color-lime-line); border-radius:18px;
    background:linear-gradient(115deg,var(--color-lime-soft) 0%,#e7f0d8 62%,var(--color-paper) 100%);
    box-shadow:var(--shadow-sm);
  }
  .manager-head h1 { margin-top:16px; font-size:clamp(1.8rem,3vw,2.5rem); letter-spacing:-.04em; color:var(--color-forest); }
  .manager-head p { max-width:58ch; }
  .manager-layout { display:grid; grid-template-columns:minmax(230px,270px) minmax(0,1fr); gap:22px; align-items:start; margin-top:20px; min-width:0; }
  .manager-rail {
    position:sticky; top:16px; padding:16px; border:1px solid var(--color-rule); border-radius:16px;
    background:var(--color-surface); box-shadow:var(--shadow-sm);
  }
  .rail-section-label { display:block; margin:2px 8px 10px; color:var(--color-subtle); font-size:10px; font-weight:800; letter-spacing:.15em; }
  .manager-workspace :global(.manager-nav) {
    display:flex; flex-direction:column; align-items:stretch; gap:4px; margin:0; padding:0;
    border:0; border-radius:0; background:transparent; overflow:visible;
  }
  .manager-workspace :global(.manager-nav .btn) {
    width:100%; min-height:42px; justify-content:flex-start; text-align:left; white-space:normal;
    padding:10px 12px; color:var(--color-ink-2); border-color:transparent; border-radius:8px; background:transparent;
  }
  .manager-workspace :global(.manager-nav .btn:hover:not(:disabled)) { background:var(--color-lime-soft); border-color:var(--color-lime-line); }
  .manager-workspace :global(.manager-nav .btn-primary) { color:var(--color-lime); background:var(--color-forest); border-color:var(--color-forest); }
  .manager-workspace :global(.manager-nav .btn-primary:hover:not(:disabled)) { background:var(--color-forest-2); color:var(--color-lime); }
  .selected-context { display:grid; gap:5px; margin:18px 0 14px; padding:14px; border:1px solid var(--color-lime-line); border-radius:11px; background:var(--color-lime-soft); }
  .selected-context .rail-section-label { margin:0 0 3px; }
  .selected-context strong { color:var(--color-forest); font-size:15px; line-height:1.3; }
  .selected-context > span:not(.rail-section-label) { color:var(--color-muted); font-size:13px; }
  .context-badges { display:flex; flex-wrap:wrap; gap:5px; margin-top:5px; }
  .context-alert { margin:4px 0 0; padding-top:8px; border-top:1px solid var(--color-amber-line); color:var(--color-amber); font-size:12px; font-weight:650; }
  .manager-main { min-width:0; }
  .manager-main > :first-child { margin-top:0; }
  .manager-main > .selected-masjid-bar { display:flex; align-items:center; justify-content:space-between; gap:12px; margin:0 0 16px; padding:12px 14px; flex-wrap:wrap; border:1px solid var(--color-lime-line); border-radius:11px; background:var(--color-lime-soft); }
  .manager-main > .selected-masjid-bar > div { display:flex; align-items:center; flex-wrap:wrap; gap:6px; }
  .manager-main :global(.invitation-inbox) { margin-bottom:16px; }
  .workspace-identity { display:flex; align-items:center; gap:11px; color:var(--color-forest); text-decoration:none; }
  .workspace-identity:hover { color:var(--color-accent); text-decoration:none; }
  .workspace-identity span { display:grid; gap:2px; }
  .workspace-identity small { font-size:9px; font-weight:800; letter-spacing:.16em; }
  .workspace-identity strong { font-size:11px; letter-spacing:.12em; }
  .manager-workspace :global(.tab-bar) {
    display:flex; gap:6px; overflow-x:auto; flex-wrap:nowrap; margin:22px 0 16px; padding:7px;
    border:1px solid var(--color-lime-line); border-radius:13px; background:var(--color-lime-soft); scrollbar-width:thin;
  }
  .manager-workspace :global(.tab-bar .btn) { flex:0 0 auto; border-color:transparent; background:transparent; box-shadow:none; }
  .manager-workspace :global(.tab-bar .btn-primary) { background:var(--color-forest); border-color:var(--color-forest); color:var(--color-lime); box-shadow:0 4px 12px rgba(8,51,41,0.18); }
  .manager-workspace :global(.panel), .manager-workspace :global(.manager-profile),
  .manager-workspace :global(.registration), .manager-workspace :global(.table-card) {
    border-color:var(--color-rule); border-radius:16px; box-shadow:var(--shadow-sm);
  }
  .manager-workspace :global(.managed-masjids), .manager-workspace :global(.invitation-inbox) { margin-top:14px; }
  .manager-workspace :global(.managed-masjids li), .manager-workspace :global(.invitation-inbox li) { border-color:var(--color-rule); }
  .manager-workspace :global(.input:focus), .manager-workspace :global(.select:focus), .manager-workspace :global(.textarea:focus) {
    outline:none; box-shadow:0 0 0 3px rgba(212,232,169,0.48); border-color:var(--color-forest);
  }
  .manager-workspace :global(.badge-verified) { background:var(--color-lime-soft); color:var(--color-forest); border-color:var(--color-lime-line); }
  .manager-workspace :global(.notice-pine) { background:var(--color-lime-soft); border-color:var(--color-lime-line); }
  .manager-workspace :global(.btn-primary) { background:var(--color-forest); border-color:var(--color-forest); color:var(--color-forest-ink); }
  .manager-workspace :global(.btn-primary:hover:not(:disabled)) { background:var(--color-forest-2); border-color:var(--color-forest-2); color:var(--color-lime); }
  .manager-workspace :global(.eyebrow) { color:var(--color-accent); }
  .manager-workspace :global(.table-card) { overflow-x:auto; }
  .manager-workspace :global(.omn-table th) { background:var(--color-lime-soft); color:var(--color-forest); }
  .manager-workspace :global(.omn-table) { font-size:13px; }
  .manager-workspace :global(.omn-table th),
  .manager-workspace :global(.omn-table td) { padding:9px 10px; }
  .manager-workspace :global(.omn-table td) { overflow-wrap:anywhere; }
  .manager-workspace :global(.omn-table .num) { white-space:nowrap; }
  .manager-workspace :global(.omn-table tbody tr:hover) { background:var(--color-paper-2); }
  .manager-workspace :global(.manager-transfers-table) { min-width:980px; }
  .manager-workspace :global(.manager-claims-table) { min-width:820px; }
  .manager-workspace :global(.manager-events-table) { min-width:600px; }
  .manager-workspace :global(.manager-documents-table) { min-width:720px; }
  .manager-workspace :global(.manager-payment-methods-table) { min-width:620px; }
  .manager-workspace :global(.table-actions) { display:flex; align-items:center; justify-content:flex-start; flex-wrap:wrap; gap:6px; }
  .manager-workspace :global(.table-actions .btn) { white-space:normal; }
  @media (max-width:1100px) {
    .manager-layout { grid-template-columns:minmax(0,1fr); gap:14px; }
    .manager-rail { position:static; }
    .manager-workspace :global(.manager-nav) { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); }
    .manager-workspace :global(.table-card .omn-table th:last-child),
    .manager-workspace :global(.table-card .omn-table td:last-child) {
      position:sticky;
      right:0;
      z-index:1;
    }
    .manager-workspace :global(.table-card .omn-table th:last-child) {
      z-index:2;
      background:var(--color-lime-soft);
    }
    .manager-workspace :global(.table-card .omn-table td:last-child) { background:var(--color-surface); }
    .manager-workspace :global(.table-card .omn-table tbody tr:hover td:last-child) { background:var(--color-paper-2); }
    .manager-workspace :global(.table-card .omn-table .table-group-heading th) { position:static; z-index:auto; }
  }
  @media (max-width:720px) {
    .journey-switcher, .participation-options { grid-template-columns:minmax(0,1fr); }
    .journey-option { min-height:0; }
    .participation-option { padding:15px; }
    .manager-auth-stage { padding-top:18px; }
    .manager-auth-card { padding:20px; border-radius:20px; }
    .manager-auth-card .journey-option { min-height:0; }
    .manager-workspace { padding-top:16px; padding-inline:16px; }
    .manager-head { padding:18px; }
    .manager-layout { grid-template-columns:minmax(0,1fr); gap:14px; }
    .manager-rail { position:static; padding:12px; }
    .manager-workspace :global(.manager-nav) { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); }
    .manager-workspace :global(.manager-nav .btn) { min-height:44px; padding:9px; }
    .manager-workspace :global(.btn) { max-width:100%; white-space:normal; overflow-wrap:anywhere; }
    .selected-context { margin:12px 0; }
  }
  .table-card { overflow-x: auto; border: var(--rule-hair) solid var(--color-rule); border-radius: var(--radius-md); background: var(--color-surface); }
  .manager-head.manager-auth-head { justify-content:center; text-align:center; }
  .manager-head.manager-auth-head > div:first-child { display:grid; justify-items:center; }
  .manager-head.manager-auth-head .workspace-identity { justify-content:center; }
  .manager-head.manager-auth-head h1 { margin-top:12px; }
  .manager-head.manager-auth-head > div:first-child > p { display:none; }
  .manager-auth-stage { display:grid; place-items:center; padding-top:clamp(20px,4vw,44px); }
  .manager-auth-card { width:min(100%,640px); margin:0; padding:clamp(20px,4vw,36px); border:1px solid var(--color-lime-line); border-radius:24px; background:linear-gradient(155deg,var(--color-surface),#fbfdf8); box-shadow:var(--shadow-md); }
  .manager-auth-heading { display:grid; gap:7px; margin-bottom:20px; }
  .manager-auth-kicker { color:var(--color-accent); font-size:10px; font-weight:800; letter-spacing:.14em; }
  .manager-auth-heading h2 { color:var(--color-forest); font-size:clamp(1.45rem,3vw,1.8rem); letter-spacing:-.035em; }
  .community-account-hint { margin:-5px 0 18px; color:var(--color-muted); font-size:var(--text-xs); line-height:1.5; }
  .community-account-hint a { color:var(--color-accent); font-weight:750; text-underline-offset:3px; }
  .manager-auth-card .journey-switcher { margin-bottom:16px; }
  .manager-auth-card .journey-option { min-height:94px; padding:14px; border-radius:14px; transition:background-color var(--dur-short) var(--ease-out),border-color var(--dur-short) var(--ease-out),box-shadow var(--dur-short) var(--ease-out),transform var(--dur-short) var(--ease-out); }
  .manager-auth-card .journey-option-active { border-color:var(--color-lime-line); box-shadow:inset 0 0 0 1px var(--color-lime-line),var(--shadow-xs); }
  .manager-auth-card .journey-option:hover { transform:translateY(-1px); }
  .manager-auth-form { display:grid; gap:14px; }
  .password-control { position:relative; }
  .password-control .input { padding-right:68px; }
  .password-toggle { position:absolute; right:8px; top:6px; min-height:34px; padding:0 10px; border:0; border-radius:8px; background:transparent; color:var(--color-accent); font-weight:700; cursor:pointer; }
  .auth-recovery { justify-self:end; color:var(--color-accent); font-size:13px; font-weight:700; text-decoration:none; }
  .auth-recovery:hover { text-decoration:underline; }
  .manager-auth-form .input { width:100%; min-height:46px; }
  .manager-auth-form > .btn { width:100%; min-height:48px; }
  .auth-mode-switcher { display:flex; gap:8px; margin-bottom:16px; flex-wrap:wrap; }
  .auth-demo-shortcuts { display:grid; gap:10px; margin:0 0 16px; padding:14px; border:1px solid var(--color-lime-line); border-radius:15px; background:var(--color-lime-soft); }
  .auth-demo-heading { display:grid; gap:3px; }
  .auth-demo-heading strong { color:var(--color-forest); font-size:14px; }
  .auth-demo-heading span, .auth-demo-option small { color:var(--color-muted); font-size:12px; line-height:1.4; }
  .auth-demo-options { display:grid; grid-template-columns:minmax(0,1fr); gap:8px; }
  .auth-demo-option { display:flex; min-width:0; align-items:center; justify-content:space-between; gap:10px; padding:11px 12px; border:1px solid var(--color-lime-line); border-radius:12px; background:var(--color-surface); color:var(--color-ink); text-align:left; cursor:pointer; }
  .auth-demo-option > span:first-child { display:grid; min-width:0; gap:3px; }
  .auth-demo-option strong { font-size:13px; }
  .auth-demo-option small { overflow-wrap:anywhere; }
  .auth-demo-fill { flex:0 0 auto; color:var(--color-forest); font-size:12px; font-weight:700; }
  @media (max-width:720px) {
    .auth-mode-switcher { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); }
    .auth-mode-switcher .btn { width:100%; min-width:0; }
    .auth-demo-options { grid-template-columns:minmax(0,1fr); }
  }
  .registration { margin: var(--space-lg) 0 var(--space-xl); border: var(--rule-hair) solid var(--color-rule); border-radius: var(--radius-md); background: var(--color-surface); overflow: hidden; }
  .registration-head { display: flex; align-items: flex-end; justify-content: space-between; gap: var(--space-lg); padding: var(--space-lg); border-bottom: var(--rule-hair) solid var(--color-rule); }
  .registration-head h2 { margin-top: var(--space-2xs); text-wrap: balance; }
  .register-lede { margin-top: var(--space-xs); font-size: var(--text-sm); }
  .eyebrow { color: var(--color-accent); font-size: var(--text-xs); font-weight: 600; }
  .owner-note { display: flex; flex-direction: column; gap: var(--space-2xs); max-width: 290px; padding: var(--space-sm) var(--space-md); border: var(--rule-hair) solid var(--color-accent-line); border-radius: var(--radius-sm); background: var(--color-accent-soft); font-size: var(--text-xs); line-height: 1.45; }
  .owner-note strong { color: var(--color-accent); font-size: var(--text-xs); }
  .stepper { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); border-bottom: var(--rule-hair) solid var(--color-rule); }
  .step-item { display: flex; align-items: center; gap: var(--space-xs); padding: var(--space-sm) var(--space-md); color: var(--color-subtle); font-size: var(--text-xs); border-right: var(--rule-hair) solid var(--color-rule); }
  .step-item:last-child { border-right: 0; }
  .step-number { display: grid; place-items: center; width: 24px; height: 24px; flex: 0 0 24px; border: var(--rule-hair) solid var(--color-rule); border-radius: var(--radius-pill); font-size: 11px; font-variant-numeric: tabular-nums; }
  .step-active { color: var(--color-ink); background: var(--color-accent-soft); font-weight: 600; }
  .step-active .step-number, .step-done .step-number { border-color: var(--color-accent); background: var(--color-accent); color: var(--color-accent-ink); }
  .step-done { color: var(--color-accent); }
  .registration > .notice { margin: var(--space-md) var(--space-lg) 0; }
  .registration-form { max-width: 820px; margin: 0 auto; padding: var(--space-xl) var(--space-lg) var(--space-lg); }
  .registration-stage { display: flex; flex-direction: column; gap: var(--space-md); min-height: 315px; }
  .stage-title { margin-bottom: var(--space-xs); }
  .stage-title h3 { margin-top: var(--space-2xs); font-size: var(--text-xl); }
  .stage-title p { margin-top: var(--space-xs); font-size: var(--text-sm); }
  .location-picker { padding-top: var(--space-2xs); }
  .coordinate-line { margin-top: var(--space-xs); font-size: var(--text-xs); font-variant-numeric: tabular-nums; }
  .contact-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--space-md); }
  .wizard-actions { display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); padding-top: var(--space-lg); margin-top: var(--space-lg); border-top: var(--rule-hair) solid var(--color-rule); }
  .wizard-hint { font-size: var(--text-xs); }
  .review-list { margin: 0; border-top: var(--rule-hair) solid var(--color-rule); }
  .review-list > div { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: var(--space-md); padding: var(--space-sm) 0; border-bottom: var(--rule-hair) solid var(--color-rule); }
  .review-list dt { color: var(--color-muted); font-size: var(--text-xs); }
  .review-list dd { margin: 0; font-size: var(--text-sm); }
  .review-list small { display: block; margin-top: var(--space-2xs); color: var(--color-muted); font-size: var(--text-xs); }
  .case-summary { display: flex; flex-direction: column; gap: var(--space-sm); margin: var(--space-lg) 0; padding: var(--space-md); border: var(--rule-hair) solid var(--color-accent-line); border-radius: var(--radius-md); background: var(--color-accent-soft); font-size: var(--text-xs); }
  .case-summary h3 { margin-top: var(--space-2xs); font-size: var(--text-title); }
  .case-summary-top { display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); }
  .recommended-docs { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--space-xs) var(--space-md); padding: var(--space-sm) 0; border-top: var(--rule-hair) solid var(--color-rule); border-bottom: var(--rule-hair) solid var(--color-rule); }
  .recommended-docs strong { grid-column: 1 / -1; }
  .recommended-docs span { position: relative; padding-left: var(--space-md); color: var(--color-muted); }
  .recommended-docs span::before { position: absolute; left: 0; content: '•'; color: var(--color-accent); }
  .documents-summary { margin-top: var(--space-md); }
  .tab-bar {
    display: flex;
    gap: var(--space-xs);
    flex-wrap: wrap;
    margin-top: var(--space-lg);
    padding-bottom: var(--space-md);
    border-bottom: var(--rule-hair) solid var(--color-rule);
  }

  .managed-masjids, .invitation-inbox { margin-top: var(--space-md); }
  .managed-masjids-heading { display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); }
  .managed-masjids h2, .invitation-inbox h2, .team-panel h2 { font-size: var(--text-title); }
  .managed-masjids-heading p, .invitation-inbox > p, .team-invite-form > p { margin-top: var(--space-2xs); font-size: var(--text-xs); }
  .managed-masjids ul { container-type: inline-size; }
  .managed-masjids ul, .invitation-inbox ul, .team-invitations ul { list-style: none; margin: var(--space-sm) 0 0; padding: 0; }
  .managed-masjids li { display: grid; grid-template-columns: minmax(0, 1fr) max-content; align-items: center; gap: var(--space-sm); padding: var(--space-sm) 0; border-top: var(--rule-hair) solid var(--color-rule); }
  .invitation-inbox li, .team-invitations li { display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); padding: var(--space-sm) 0; border-top: var(--rule-hair) solid var(--color-rule); }
  .managed-masjids li > div, .invitation-inbox li > div, .team-invitations li > div { display: flex; flex: 1 1 auto; flex-direction: column; gap: var(--space-2xs); min-width: 0; overflow-wrap: anywhere; }
  .managed-masjids li > div span, .invitation-inbox li > div span, .team-invitations li > div span { font-size: var(--text-xs); }
  .managed-masjids li .btn { justify-self: end; flex: 0 0 auto; width: max-content; min-width: 104px; max-width: 100%; white-space: nowrap; overflow-wrap: normal; }
  .managed-masjids li.active { background: var(--color-accent-soft); padding: var(--space-sm); border-radius: var(--radius-sm); }
  .team-invite-form, .team-invitations { display: flex; flex-direction: column; align-items: stretch; gap: var(--space-md); }

  .two-col {
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
    gap: var(--space-lg);
    align-items: start;
  }
  .manager-posts { margin-top: var(--space-lg); border: var(--rule-hair) solid var(--color-rule); border-radius: var(--radius-md); padding: var(--space-md); background: var(--color-surface); }
  .manager-posts h3 { font-size: var(--text-title); }
  .btn-danger { border-color: #b6473b; color: #96372d; }
  .btn-danger:hover { background: #fff0ed; }
  .manager-profile { display: flex; flex-direction: column; gap: var(--space-md); margin-top: var(--space-md); }
  .profile-settings-head { display: flex; align-items: flex-start; justify-content: space-between; gap: var(--space-md); flex-wrap: wrap; }
  .profile-settings-head h2 { margin-top: var(--space-2xs); }
  .profile-settings-head p:not(.eyebrow) { margin-top: var(--space-2xs); font-size: var(--text-sm); }
  .profile-status { display: flex; align-items: center; gap: var(--space-xs); }
  .profile-review-notice { margin: 0; }
  .profile-edit-form { display: flex; flex-direction: column; gap: var(--space-lg); }
  .profile-edit-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--space-lg); }
  .profile-edit-fields { display: flex; flex-direction: column; gap: var(--space-md); }
  .profile-location { display: flex; flex-direction: column; gap: var(--space-sm); min-width: 0; }
  .profile-location h3, .profile-image-panel h3 { font-size: var(--text-title); }
  .profile-location > p { font-size: var(--text-xs); }
  .profile-coordinates { margin-top: var(--space-xs); }
  .profile-form-actions { display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); flex-wrap: wrap; padding-top: var(--space-md); border-top: var(--rule-hair) solid var(--color-rule); }
  .profile-form-actions > span { max-width: 520px; font-size: var(--text-xs); }
  .profile-image-panel { display: grid; grid-template-columns: minmax(0, 1fr) minmax(180px, 280px); gap: var(--space-md); align-items: start; }
  .profile-image-panel > div:first-child { grid-column: 1 / -1; }
  .profile-image-panel p { margin-top: var(--space-2xs); font-size: var(--text-xs); }
  .profile-image-preview { display: block; width: 100%; max-height: 200px; object-fit: cover; border-radius: var(--radius-md); border: var(--rule-hair) solid var(--color-rule); }
  .profile-image-controls { display: flex; flex-direction: column; gap: var(--space-sm); }
  .profile-image-controls .field { display: flex; flex-direction: column; gap: var(--space-xs); }
  .form-actions, .doc-preview-head, .doc-preview-head > div { display: flex; align-items: center; justify-content: space-between; gap: var(--space-xs); flex-wrap: wrap; }
  .image-remove { display: flex; align-items: center; gap: var(--space-xs); font-size: var(--text-sm); }
  .current-image { display: flex; align-items: center; gap: var(--space-sm); font-size: var(--text-xs); }
  .current-image img { width: 96px; height: 64px; object-fit: cover; border: var(--rule-hair) solid var(--color-rule); border-radius: var(--radius-sm); }
  .doc-preview { margin-top: var(--space-md); }
  .doc-preview iframe { display: block; width: 100%; height: 560px; border: var(--rule-hair) solid var(--color-rule); border-radius: var(--radius-sm); margin-top: var(--space-md); }
  .doc-preview img { display: block; max-width: 100%; max-height: 560px; object-fit: contain; margin: var(--space-md) auto 0; }
  .preview-skeleton { height: 180px; background: var(--color-paper-2); border-radius: var(--radius-sm); margin-bottom: var(--space-sm); }

  @media (max-width: 860px) {
    .two-col {
      grid-template-columns: minmax(0, 1fr);
    }
    .profile-edit-grid { grid-template-columns: minmax(0, 1fr); }
    .profile-image-panel { grid-template-columns: minmax(0, 1fr); }
    .profile-image-panel > div:first-child { grid-column: auto; }
  }
  @media (max-width: 620px) {
    .registration-head { align-items: stretch; flex-direction: column; padding: var(--space-lg) var(--space-md); gap: var(--space-md); }
    .owner-note { max-width: none; }
    .stepper { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
    .step-item { padding: var(--space-sm); border-bottom: var(--rule-hair) solid var(--color-rule); }
    .registration-form { padding: var(--space-lg) var(--space-md); }
    .registration-stage { min-height: 0; }
    .contact-grid { grid-template-columns: minmax(0, 1fr); }
    .wizard-actions { align-items: stretch; flex-direction: column-reverse; }
    .wizard-actions .btn { width: 100%; }
    .wizard-hint { text-align: center; }
    .review-list > div { grid-template-columns: minmax(0, 1fr); gap: var(--space-2xs); }
    .recommended-docs { grid-template-columns: minmax(0, 1fr); }
    .managed-masjids li, .invitation-inbox li, .team-invitations li { align-items: flex-start; flex-direction: column; }
    .profile-status, .profile-form-actions { align-items: stretch; flex-direction: column; }
    .profile-image-preview { max-height: 240px; }
  }
  @container (max-width: 360px) {
    .managed-masjids li { grid-template-columns: minmax(0, 1fr); align-items: stretch; }
    .managed-masjids li .btn { justify-self: start; }
  }
</style>
