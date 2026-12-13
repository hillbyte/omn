<script lang="ts">
  import { onMount } from 'svelte'
  import { apiFetch } from '$lib/api'
  import OmnLogo from '$lib/components/OmnLogo.svelte'
  import { parseAuthReturnPath, type AuthReturnPath } from '$lib/auth-return-to'
  let returnTo = $state<AuthReturnPath>('/dashboard')
  let email = $state('')
  let submitting = $state(false)
  let submitted = $state(false)
  let error = $state('')
  onMount(() => {
    returnTo = parseAuthReturnPath(new URLSearchParams(window.location.search).get('returnTo'))
  })
  async function requestReset(event: SubmitEvent) {
    event.preventDefault(); submitting = true; error = ''
    try { await apiFetch('/v1/auth/request-password-reset', { method: 'POST', body: JSON.stringify({ email: email.trim(), returnTo }) }); submitted = true }
    catch { error = 'We could not process this request. Please try again.' }
    finally { submitting = false }
  }
</script>
<svelte:head><title>Reset password · Open Masjid Network</title></svelte:head>
<main class="auth-page"><section class="auth-card" aria-labelledby="forgot-title">
<a href="/" class="brand" aria-label="Open Masjid Network home"><OmnLogo size={42}/><span>OPEN MASJID NETWORK</span></a>
<div class="eyebrow">ACCOUNT RECOVERY</div><h1 id="forgot-title">Forgot your password?</h1>
{#if submitted}<p class="feedback" role="status" aria-live="polite" data-testid="forgot-status">If an account matches that email, we’ll send a password reset link shortly. Check your inbox.</p><a class="primary" href={returnTo} data-testid="forgot-back">Back to sign in</a>
{:else}<p class="lede">Enter your account email and we’ll send reset instructions if it’s registered.</p>{#if error}<p class="error" role="alert" data-testid="forgot-error">{error}</p>{/if}<form onsubmit={requestReset}>
<label for="recovery-email">Email address</label><input id="recovery-email" data-testid="forgot-email" type="email" autocomplete="email" bind:value={email} required />
<button class="primary" type="submit" data-testid="forgot-submit" disabled={submitting}>{submitting ? 'Sending…' : 'Send reset link'}</button></form><a class="text-link" href={returnTo}>Return to sign in</a>{/if}
</section></main>
<style>
.auth-page{min-height:100dvh;display:grid;place-items:center;padding:24px;background:radial-gradient(ellipse at 85% 10%,#e6efda 0,transparent 38%),var(--color-paper)}.auth-card{width:min(100%,480px);padding:clamp(24px,5vw,44px);background:var(--color-surface);border:1px solid var(--color-rule);border-radius:24px;box-shadow:var(--shadow-md)}.brand{display:flex;align-items:center;gap:12px;margin-bottom:38px;color:var(--color-forest);font-size:10px;font-weight:800;letter-spacing:.15em;text-decoration:none}.eyebrow{color:var(--color-accent);font-size:11px;font-weight:800;letter-spacing:.13em}h1{margin:10px 0;color:var(--color-forest);font-size:clamp(28px,6vw,38px);letter-spacing:-.04em}.lede,.feedback{color:var(--color-muted);line-height:1.6}form{display:grid;gap:10px;margin-top:24px}label{font-size:13px;font-weight:700;color:var(--color-ink)}input{width:100%;min-height:48px;padding:0 14px;border:1px solid var(--color-rule-2);border-radius:11px;background:var(--color-paper);color:var(--color-ink);font:inherit}input:focus{outline:3px solid #d4e8a9;outline-offset:1px}.primary{min-height:48px;display:inline-flex;align-items:center;justify-content:center;padding:0 20px;border:0;border-radius:999px;background:var(--color-forest);color:white;text-decoration:none;font:inherit;font-weight:700;cursor:pointer}.text-link{display:inline-block;margin-top:20px;color:var(--color-accent);font-weight:700}.error{padding:12px;border-radius:10px;background:#fff0ec;color:#8e3427}@media(max-width:480px){.auth-page{padding:16px}.auth-card{border-radius:20px}.primary{width:100%}}
</style>
