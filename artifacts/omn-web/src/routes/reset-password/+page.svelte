<script lang="ts">
  import { onMount } from 'svelte'
  import { replaceState } from '$app/navigation'
  import { page } from '$app/state'
  import { apiFetch } from '$lib/api'
  import { parseAuthReturnPath, type AuthReturnPath } from '$lib/auth-return-to'
  import OmnLogo from '$lib/components/OmnLogo.svelte'
  let returnTo = $state<AuthReturnPath>('/dashboard')
  let token = $state('')
  let password = $state('')
  let confirmation = $state('')
  let submitting = $state(false)
  let pageState = $state<'loading'|'ready'|'success'|'error'>('loading')
  let message = $state('Checking your reset link…')
  let showPassword = $state(false)
  onMount(() => {
    returnTo = parseAuthReturnPath(new URLSearchParams(window.location.search).get('returnTo'))
    token = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token') ?? ''
    if (!token) {
      pageState = 'error'
      message = 'This reset link is missing its token.'
      return
    }

    pageState = 'ready'
    message = ''
    try {
      replaceState(window.location.pathname, page.state)
    } catch {
      // Keep the token in the fragment if SvelteKit cannot update browser history.
    }
  })
  async function reset(event: SubmitEvent) {
    event.preventDefault(); message = ''
    if (password !== confirmation) { message = 'Passwords do not match.'; return }
    submitting = true
    try { await apiFetch('/v1/auth/confirm-password-reset', { method: 'POST', body: JSON.stringify({ token, password }) }); pageState = 'success'; message = 'Your password has been changed. Sign in with the new password.' }
    catch (err) { pageState = 'error'; message = err instanceof Error ? err.message : 'This link is invalid or has expired.' }
    finally { submitting = false }
  }
</script>
<svelte:head><title>Choose a new password · Open Masjid Network</title></svelte:head>
<main class="auth-page"><section class="auth-card" aria-labelledby="reset-title">
<a href="/" class="brand" aria-label="Open Masjid Network home"><OmnLogo size={42}/><span>OPEN MASJID NETWORK</span></a><div class="eyebrow">ACCOUNT RECOVERY</div>
<h1 id="reset-title">{pageState === 'success' ? 'Password updated' : 'Choose a new password'}</h1>
{#if pageState === 'loading'}<p role="status" data-testid="reset-loading">{message}</p><div class="skeleton"></div>
{:else if pageState === 'success'}<p class="feedback" role="status" aria-live="polite" data-testid="reset-status">{message}</p><a class="primary" href={returnTo} data-testid="reset-sign-in">Continue to sign in</a>
{:else if pageState === 'error'}<p class="error" role="alert" aria-live="polite" data-testid="reset-error">{message}</p><div class="actions"><a class="primary" href="/forgot-password?returnTo={encodeURIComponent(returnTo)}" data-testid="reset-recovery">Request another link</a><a class="secondary" href={returnTo}>Return to sign in</a></div>
{:else}<p class="lede">Use a new password you haven’t used for this account before.</p><form onsubmit={reset}>
<label for="new-password">New password</label><div class="password-control"><input id="new-password" data-testid="reset-password" type={showPassword?'text':'password'} bind:value={password} autocomplete="new-password" minlength="8" required /><button class="toggle" type="button" data-testid="reset-password-toggle" onclick={()=>showPassword=!showPassword} aria-label={showPassword?'Hide password':'Show password'} aria-pressed={showPassword}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="3" />{#if showPassword}<path d="m4 4 16 16" />{/if}</svg></button></div>
<label for="confirm-password">Confirm new password</label><input id="confirm-password" data-testid="reset-confirm" type={showPassword?'text':'password'} bind:value={confirmation} autocomplete="new-password" minlength="8" required />
{#if message}<p class="error" role="alert" data-testid="reset-form-error">{message}</p>{/if}<button class="primary" type="submit" data-testid="reset-submit" disabled={submitting}>{submitting?'Saving…':'Save new password'}</button></form>{/if}
</section></main>
<style>
.auth-page{min-height:100dvh;display:grid;place-items:center;padding:24px;background:radial-gradient(ellipse at 85% 10%,#e6efda 0,transparent 38%),var(--color-paper)}.auth-card{width:min(100%,480px);padding:clamp(24px,5vw,44px);background:var(--color-surface);border:1px solid var(--color-rule);border-radius:24px;box-shadow:var(--shadow-md)}.brand{display:flex;align-items:center;gap:12px;margin-bottom:38px;color:var(--color-forest);font-size:10px;font-weight:800;letter-spacing:.15em;text-decoration:none}.eyebrow{color:var(--color-accent);font-size:11px;font-weight:800;letter-spacing:.13em}h1{margin:10px 0;color:var(--color-forest);font-size:clamp(28px,6vw,38px);letter-spacing:-.04em}.lede,.feedback{color:var(--color-muted);line-height:1.6}form{display:grid;gap:11px;margin-top:23px}label{font-size:13px;font-weight:700;color:var(--color-ink)}input{width:100%;min-width:0;min-height:48px;padding:0 14px;border:1px solid var(--color-rule-2);border-radius:11px;background:var(--color-paper);color:var(--color-ink);font:inherit}.password-control{position:relative}.password-control input{padding-right:66px}.toggle{position:absolute;right:8px;top:7px;display:grid;width:40px;min-height:34px;place-items:center;border:0;border-radius:8px;background:transparent;color:var(--color-accent);cursor:pointer}.primary,.secondary{min-height:48px;display:inline-flex;align-items:center;justify-content:center;padding:0 20px;border-radius:999px;text-decoration:none;font:inherit;font-weight:700}.primary{border:0;background:var(--color-forest);color:white;cursor:pointer}.secondary{border:1px solid var(--color-rule);color:var(--color-forest)}.error{padding:12px;border-radius:10px;background:#fff0ec;color:#8e3427;line-height:1.5}.actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:20px}.skeleton{height:10px;margin-top:24px;border-radius:8px;background:var(--color-paper-2);animation:pulse 1.2s ease-in-out infinite alternate}@keyframes pulse{to{opacity:.5}}@media(max-width:480px){.auth-page{padding:16px}.auth-card{border-radius:20px}.actions>*{width:100%}}
</style>
