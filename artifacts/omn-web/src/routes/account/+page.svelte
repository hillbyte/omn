<script lang="ts">
  import { onMount } from 'svelte'
  import { ApiRequestError, apiFetch } from '$lib/api'
  import { demoShortcuts } from '$lib/demo-shortcuts'
  import { defaultPhoneCountryCode, normalizePhoneNumber, type PhoneCountryCode } from '$lib/phone'
  import OmnLogo from '$lib/components/OmnLogo.svelte'
  import PhoneNumberField from '$lib/components/PhoneNumberField.svelte'

  type AuthMode = 'login' | 'register'
  interface AccountUser {
    id: string
    email: string
    name: string
    role: string
  }

  let mode = $state<AuthMode>('login')
  let name = $state('')
  let phoneDraft = $state('')
  let phoneCountryCode = $state<PhoneCountryCode>(defaultPhoneCountryCode('India'))
  let email = $state('')
  let password = $state('')
  let showPassword = $state(false)
  let submitting = $state(false)
  let signOutSubmitting = $state(false)
  let resendSubmitting = $state(false)
  let resendAvailable = $state(false)
  let checkingSession = $state(true)
  let signedInUser = $state<AccountUser | null>(null)
  let returnTarget = $state('/giving')
  let errorMessage = $state('')
  let statusMessage = $state('')

  function safeReturnTarget(value: string | null): string {
    if (value === '/giving' || value === '/following') return value
    if (value && /^\/masjid\/[a-z0-9-]+$/.test(value)) return value
    return '/giving'
  }

  async function checkSession() {
    try {
      const response = await apiFetch<{ user: AccountUser | null }>('/v1/auth/me?audience=web')
      signedInUser = response.data.user
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : 'We could not check your sign-in status.'
    } finally {
      checkingSession = false
    }
  }

  async function submitAuth(event: SubmitEvent) {
    event.preventDefault()
    errorMessage = ''
    statusMessage = ''
    submitting = true

    try {
      if (mode === 'login') {
        await apiFetch('/v1/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim(), password, audience: 'web' }),
        })
        window.location.assign(returnTarget)
        return
      }

      const phone = normalizePhoneNumber(phoneDraft, phoneCountryCode)
      if (!phone) throw new Error('Enter a valid phone number for the selected country.')

      const result = await apiFetch<{ user: AccountUser; emailSent: boolean }>('/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          password,
          name: name.trim(),
          phone,
          returnTo: '/account',
        }),
      })
      email = result.data.user.email
      password = ''
      mode = 'login'
      resendAvailable = !result.data.emailSent
      statusMessage = result.data.emailSent
        ? 'Community account created. Check your email and verify it before signing in.'
        : 'Your account was created, but the verification email could not be sent. Request another link below.'
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : 'We could not complete that request.'
      resendAvailable = Boolean(error instanceof ApiRequestError && error.code === 'EMAIL_NOT_VERIFIED')
    } finally {
      submitting = false
    }
  }

  async function resendVerification() {
    resendSubmitting = true
    errorMessage = ''
    statusMessage = ''
    try {
      await apiFetch('/v1/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), returnTo: '/account' }),
      })
      statusMessage = 'If this address still needs verification, a new link will arrive by email.'
      resendAvailable = false
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : 'We could not request another verification email.'
    } finally {
      resendSubmitting = false
    }
  }

  async function signOut() {
    signOutSubmitting = true
    errorMessage = ''
    statusMessage = ''

    try {
      await apiFetch('/v1/auth/logout?audience=web', { method: 'POST' })
      signedInUser = null
      email = ''
      password = ''
      mode = 'login'
      statusMessage = 'You have signed out.'
      window.dispatchEvent(new Event('omn:auth-changed'))
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : 'We could not sign you out.'
    } finally {
      signOutSubmitting = false
    }
  }

  function fillDemoDonor() {
    if (!demoShortcuts) return
    mode = 'login'
    email = demoShortcuts.donor.email
    password = demoShortcuts.donor.password
    errorMessage = ''
    statusMessage = ''
  }

  onMount(() => {
    const params = new URLSearchParams(window.location.search)
    returnTarget = safeReturnTarget(params.get('next'))
    mode = params.get('mode') === 'register' ? 'register' : 'login'
    void checkSession()
  })
</script>

<svelte:head>
  <title>Community account — Open Masjid Network</title>
  <meta
    name="description"
    content="Create or sign in to a community account to follow masjids and review your giving history."
  />
</svelte:head>

<main class="account-page">
  <section class="account-card" aria-labelledby="account-title">
    <a href="/" class="brand" aria-label="Open Masjid Network home">
      <OmnLogo size={44} />
      <span>OPEN MASJID NETWORK</span>
    </a>

    {#if checkingSession}
      <div class="session-state" role="status" aria-live="polite">
        <span class="loading-mark" aria-hidden="true"></span>
        <p>Checking your account…</p>
      </div>
    {:else if signedInUser}
      <p class="eyebrow">COMMUNITY ACCOUNT</p>
      <h1 id="account-title">You’re signed in</h1>
      <p class="lede">Signed in as <strong>{signedInUser.name}</strong> · {signedInUser.email}</p>
      {#if errorMessage}
        <p class="notice notice-error" role="alert" data-testid="community-auth-error">{errorMessage}</p>
      {/if}
      <div class="member-actions">
        <a class="primary" href="/giving">Open My Giving</a>
        <a class="secondary" href="/following">Manage followed masjids</a>
        <a class="text-link" href="/dashboard">Open volunteer workspace</a>
        <button
          class="secondary sign-out-button"
          type="button"
          onclick={signOut}
          disabled={signOutSubmitting}
          data-testid="community-sign-out"
        >
          {signOutSubmitting ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
    {:else}
      <p class="eyebrow">COMMUNITY ACCOUNT</p>
      <h1 id="account-title">{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
      <p class="lede">
        Sign in as a community member to follow masjids and review giving. Masjid registration and volunteer access have their own workspace.
      </p>

      <div class="mode-switcher" role="group" aria-label="Account action">
        <button
          type="button"
          class:active={mode === 'login'}
          aria-pressed={mode === 'login'}
          onclick={() => { mode = 'login'; errorMessage = ''; statusMessage = ''; resendAvailable = false }}
          data-testid="community-mode-login"
        >
          Sign in
        </button>
        <button
          type="button"
          class:active={mode === 'register'}
          aria-pressed={mode === 'register'}
          onclick={() => { mode = 'register'; errorMessage = ''; statusMessage = ''; resendAvailable = false }}
          data-testid="community-mode-register"
        >
          Create account
        </button>
      </div>

      {#if demoShortcuts}
        <aside class="demo-card" aria-label="Community demo account">
          <div class="demo-heading">
            <strong>Try the community demo</strong>
            <span>Public sample account. It contains no real giving history.</span>
          </div>
          <button type="button" class="demo-option" onclick={fillDemoDonor} data-testid="community-demo-fill">
            <span><strong>Community member</strong><small>{demoShortcuts.donor.email}</small></span>
            <span class="fill-action">Fill login</span>
          </button>
        </aside>
      {/if}

      {#if errorMessage}
        <p class="notice notice-error" role="alert" data-testid="community-auth-error">{errorMessage}</p>
      {/if}
      {#if statusMessage}
        <p class="notice notice-success" role="status" aria-live="polite" data-testid="community-auth-status">{statusMessage}</p>
      {/if}

      <form class="account-form" onsubmit={submitAuth}>
        {#if mode === 'register'}
          <div class="field">
            <label class="label" for="community-name">Full name</label>
            <input
              id="community-name"
              class="input"
              bind:value={name}
              autocomplete="name"
              minlength="2"
              required
              data-testid="community-name"
            />
          </div>
          <PhoneNumberField
            id="community-phone"
            label="Mobile number"
            bind:number={phoneDraft}
            bind:countryCode={phoneCountryCode}
          />
        {/if}

        <div class="field">
          <label class="label" for="community-email">Email</label>
          <input
            id="community-email"
            class="input"
            type="email"
            bind:value={email}
            autocomplete="email"
            required
            data-testid="community-email"
          />
        </div>

        <div class="field">
          <label class="label" for="community-password">Password</label>
          <div class="password-control">
            <input
              id="community-password"
              class="input"
              type={showPassword ? 'text' : 'password'}
              bind:value={password}
              autocomplete={mode === 'login' ? 'current-password' : 'new-password'}
              minlength={mode === 'register' ? 8 : undefined}
              required
              data-testid="community-password"
            />
            <button
              type="button"
              class="password-toggle"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              onclick={() => (showPassword = !showPassword)}
              data-testid="community-password-toggle"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8">
                <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" />
                <circle cx="12" cy="12" r="3" />
                {#if showPassword}<path d="m4 4 16 16" />{/if}
              </svg>
            </button>
          </div>
        </div>

        {#if mode === 'login'}
          <a class="forgot-link" href="/forgot-password?returnTo=%2Faccount" data-testid="community-forgot-password">Forgot password?</a>
        {/if}
        <button class="primary submit-button" type="submit" disabled={submitting} data-testid="community-auth-submit">
          {submitting ? 'Please wait…' : mode === 'login' ? 'Sign in to your account' : 'Create community account'}
        </button>
        {#if resendAvailable}
          <button
            type="button"
            class="secondary resend-button"
            onclick={resendVerification}
            disabled={resendSubmitting}
            data-testid="community-resend-verification"
          >
            {resendSubmitting ? 'Sending…' : 'Resend verification email'}
          </button>
        {/if}
      </form>
    {/if}

    <div class="account-footer">
      <a href="/giving">My Giving</a>
      <span aria-hidden="true">·</span>
      <a href="/following">Followed masjids</a>
      <span aria-hidden="true">·</span>
      <a href="/dashboard">Masjid &amp; volunteer access</a>
    </div>
  </section>
</main>

<style>
  .account-page { min-height:70vh; display:grid; place-items:center; padding:clamp(28px,5vw,64px) 16px; background:radial-gradient(ellipse at 84% 4%,rgba(212,232,169,.28),transparent 31rem),var(--color-paper); }
  .account-card { width:min(100%,720px); padding:clamp(22px,4vw,42px); border:1px solid var(--color-rule); border-radius:var(--radius-lg); background:var(--color-surface); box-shadow:var(--shadow-md); }
  .brand { display:inline-flex; align-items:center; gap:12px; margin-bottom:clamp(24px,4vw,38px); color:var(--color-forest); font-size:10px; font-weight:800; letter-spacing:.15em; text-decoration:none; }
  .eyebrow { color:var(--color-accent); font-size:11px; font-weight:800; letter-spacing:.13em; }
  h1 { margin:8px 0 6px; color:var(--color-forest); font-size:clamp(30px,5vw,42px); letter-spacing:-.055em; }
  .lede { max-width:590px; color:var(--color-muted); font-size:var(--text-sm); line-height:1.6; }
  .mode-switcher { display:flex; gap:8px; margin:22px 0 18px; padding:4px; border:1px solid var(--color-rule); border-radius:var(--radius-pill); background:var(--color-paper); }
  .mode-switcher button { flex:1; min-height:42px; border:0; border-radius:var(--radius-pill); background:transparent; color:var(--color-muted); font:inherit; font-size:var(--text-sm); font-weight:700; cursor:pointer; }
  .mode-switcher button.active { background:var(--color-forest); color:white; }
  .demo-card { display:grid; gap:12px; margin:18px 0; padding:16px; border:1px solid var(--color-lime-line); border-radius:var(--radius-md); background:var(--color-lime-soft); }
  .demo-heading { display:grid; gap:3px; }
  .demo-heading strong { color:var(--color-forest); font-size:var(--text-sm); }
  .demo-heading span { color:var(--color-muted); font-size:var(--text-xs); line-height:1.45; }
  .demo-option { display:flex; align-items:center; justify-content:space-between; gap:12px; min-height:62px; padding:12px 14px; border:1px solid var(--color-rule); border-radius:var(--radius-sm); background:var(--color-surface); color:var(--color-ink); text-align:left; cursor:pointer; }
  .demo-option > span:first-child { display:grid; gap:3px; min-width:0; }
  .demo-option strong { font-size:var(--text-sm); }
  .demo-option small { overflow-wrap:anywhere; color:var(--color-muted); font-size:var(--text-xs); }
  .fill-action { flex:0 0 auto; color:var(--color-accent); font-size:var(--text-xs); font-weight:750; }
  .notice { margin:14px 0; padding:12px 14px; border-radius:var(--radius-sm); font-size:var(--text-sm); line-height:1.5; }
  .notice-error { background:#fff0ec; color:#8e3427; }
  .notice-success { background:var(--color-accent-soft); color:var(--color-accent); }
  .account-form { display:grid; gap:16px; margin-top:20px; }
  .field { min-width:0; }
  .label { display:block; margin-bottom:7px; color:var(--color-ink); font-size:var(--text-sm); font-weight:700; }
  .field > .input, .password-control > .input { width:100%; min-height:50px; }
  .password-control { position:relative; }
  .password-control input { padding-right:62px; }
  .password-toggle { position:absolute; top:7px; right:7px; display:grid; width:40px; min-height:36px; place-items:center; border:0; border-radius:8px; background:transparent; color:var(--color-accent); cursor:pointer; }
  .password-toggle svg { width:19px; height:19px; }
  .forgot-link { justify-self:end; color:var(--color-accent); font-size:var(--text-xs); font-weight:700; text-underline-offset:3px; }
  .primary, .secondary { display:inline-flex; min-height:48px; align-items:center; justify-content:center; padding:0 20px; border-radius:var(--radius-pill); font:inherit; font-size:var(--text-sm); font-weight:750; text-align:center; text-decoration:none; cursor:pointer; }
  .primary { border:1px solid var(--color-forest); background:var(--color-forest); color:#fff; }
  .primary:hover:not(:disabled) { background:var(--color-accent); border-color:var(--color-accent); }
  .secondary { border:1px solid var(--color-rule); background:var(--color-surface); color:var(--color-forest); }
  .submit-button { width:100%; }
  .resend-button { width:100%; }
  .primary:disabled, .secondary:disabled { cursor:progress; opacity:.65; }
  .account-footer { display:flex; align-items:center; justify-content:center; flex-wrap:wrap; gap:8px 12px; margin-top:24px; padding-top:18px; border-top:1px solid var(--color-rule); color:var(--color-muted); font-size:var(--text-xs); }
  .account-footer a, .text-link { color:var(--color-accent); font-weight:700; text-underline-offset:3px; }
  .member-actions { display:grid; gap:10px; width:min(100%,400px); margin-top:22px; }
  .member-actions .text-link { justify-self:start; margin-top:5px; }
  .session-state { display:flex; align-items:center; gap:12px; min-height:120px; color:var(--color-muted); }
  .loading-mark { width:24px; height:24px; border:3px solid var(--color-lime-line); border-top-color:var(--color-forest); border-radius:50%; animation:spin .85s linear infinite; }
  @keyframes spin { to { transform:rotate(360deg); } }
  @media (max-width:540px) {
    .account-page { padding:22px 12px; }
    .account-card { padding:22px 16px; border-radius:20px; }
    .account-footer { justify-content:flex-start; }
    .demo-option { align-items:flex-start; }
  }
  @media (prefers-reduced-motion:reduce) { .loading-mark { animation:none; } }
</style>
