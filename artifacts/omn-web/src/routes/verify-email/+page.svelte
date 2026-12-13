<script lang="ts">
  import { onMount } from 'svelte'
  import { replaceState } from '$app/navigation'
  import { page } from '$app/state'
  import { apiFetch } from '$lib/api'
  import { parseAuthReturnPath, type AuthReturnPath } from '$lib/auth-return-to'
  import OmnLogo from '$lib/components/OmnLogo.svelte'

  let returnTo = $state<AuthReturnPath>('/dashboard')
  let pageState = $state<'loading' | 'success' | 'error'>('loading')
  let message = $state('Checking your verification link…')

  function clearTokenFromAddress() {
    try {
      replaceState(window.location.pathname, page.state)
    } catch {
      // The verification request can still proceed if URL cleanup is unavailable.
    }
  }

  onMount(async () => {
    returnTo = parseAuthReturnPath(new URLSearchParams(window.location.search).get('returnTo'))
    const token = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token')
    if (!token) { pageState = 'error'; message = 'This verification link is missing its token.'; return }

    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 20_000)
    try {
      await apiFetch('/v1/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ token }),
        signal: controller.signal,
      })
      pageState = 'success'; message = 'Your email is verified. You can now sign in to OMN.'
    } catch (err) {
      pageState = 'error'
      message = controller.signal.aborted
        ? 'The verification service did not respond. Please request a new link and try again.'
        : err instanceof Error
          ? err.message
          : 'This link is invalid or has expired.'
    } finally {
      window.clearTimeout(timeout)
      clearTokenFromAddress()
    }
  })
</script>
<svelte:head><title>Verify your email · Open Masjid Network</title></svelte:head>
<main class="auth-page"><section class="auth-card" aria-labelledby="verify-title">
  <a href="/" class="brand" aria-label="Open Masjid Network home"><OmnLogo size={42}/><span>OPEN MASJID NETWORK</span></a>
  <div class="eyebrow">ACCOUNT VERIFICATION</div><h1 id="verify-title">{pageState === 'loading' ? 'One moment' : pageState === 'success' ? 'Email verified' : 'Link unavailable'}</h1>
  <p class="message" role="status" aria-live="polite" data-testid="verify-status">{message}</p>
  {#if pageState === 'loading'}<div class="skeleton" data-testid="verify-loading" aria-label="Verifying email"></div>{/if}
  {#if pageState === 'success'}<a class="primary" data-testid="verify-sign-in" href={returnTo}>Continue to sign in</a>{:else if pageState === 'error'}<div class="actions"><a class="primary" data-testid="verify-recovery" href={returnTo}>Sign in or request a new link</a></div>{/if}
</section></main>
<style>
.auth-page{min-height:100dvh;display:grid;place-items:center;padding:24px;background:radial-gradient(ellipse at 85% 10%,#e6efda 0,transparent 38%),var(--color-paper)}.auth-card{width:min(100%,480px);padding:clamp(24px,5vw,44px);background:var(--color-surface);border:1px solid var(--color-rule);border-radius:24px;box-shadow:var(--shadow-md)}.brand{display:flex;align-items:center;gap:12px;margin-bottom:38px;color:var(--color-forest);font-size:10px;font-weight:800;letter-spacing:.15em;text-decoration:none}.eyebrow{color:var(--color-accent);font-size:11px;font-weight:800;letter-spacing:.13em}h1{margin:10px 0;color:var(--color-forest);font-size:clamp(28px,6vw,38px);letter-spacing:-.04em}.message{color:var(--color-muted);line-height:1.6}.primary{min-height:48px;display:inline-flex;align-items:center;justify-content:center;padding:0 20px;border-radius:999px;background:var(--color-forest);color:white;text-decoration:none;font-weight:700}.actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:24px}.skeleton{height:10px;margin-top:25px;border-radius:8px;background:linear-gradient(90deg,var(--color-paper-2),var(--color-paper),var(--color-paper-2));background-size:200% 100%;animation:shimmer 1.5s ease-in-out infinite}@keyframes shimmer{to{background-position:-200% 0}}@media(max-width:480px){.auth-page{padding:16px}.auth-card{border-radius:20px}.actions>*{width:100%}}
</style>
