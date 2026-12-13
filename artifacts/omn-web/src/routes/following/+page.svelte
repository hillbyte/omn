<script lang="ts">
  import { onMount } from 'svelte'
  import { apiFetch } from '$lib/api'
  import Mascot from '$lib/components/Mascot.svelte'
  import CountryLocation from '$lib/components/CountryLocation.svelte'
  import type { MyMasjidFollow } from '@workspace/api-client-react'

  type AlertPreference = 'alertEvents' | 'alertNeeds'

  let follows = $state<MyMasjidFollow[]>([])
  let loading = $state(true)
  let signedOut = $state(false)
  let pageError = $state('')
  let actionError = $state('')
  let statusMessage = $state('')
  let savingMasjidId = $state('')

  async function loadFollows() {
    loading = true
    pageError = ''
    try {
      const session = await apiFetch<{ user: unknown | null }>('/v1/auth/me?audience=web')
      if (!session.data.user) {
        signedOut = true
        follows = []
        return
      }

      signedOut = false
      const response = await apiFetch<{ follows: MyMasjidFollow[] }>('/v1/me/follows')
      follows = response.data.follows
    } catch (error) {
      pageError = error instanceof Error ? error.message : 'Your followed masjids could not be loaded.'
    } finally {
      loading = false
    }
  }

  async function updatePreference(follow: MyMasjidFollow, key: AlertPreference, enabled: boolean) {
    if (savingMasjidId) return
    actionError = ''
    statusMessage = ''
    savingMasjidId = follow.masjidId
    const previous = follows.find((item) => item.masjidId === follow.masjidId)
    if (!previous) {
      savingMasjidId = ''
      return
    }
    const next = { ...previous, [key]: enabled }
    follows = follows.map((item) => (item.masjidId === follow.masjidId ? next : item))

    try {
      const response = await apiFetch<{ follow: MyMasjidFollow }>(
        `/v1/me/follows/${follow.masjidId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            alertEvents: next.alertEvents,
            alertNeeds: next.alertNeeds,
          }),
        },
      )
      follows = follows.map((item) =>
        item.masjidId === follow.masjidId ? response.data.follow : item,
      )
      statusMessage = `Alert choices saved for ${follow.name}.`
    } catch (error) {
      follows = follows.map((item) => (item.masjidId === follow.masjidId ? previous : item))
      actionError = error instanceof Error ? error.message : 'Alert choices could not be saved.'
    } finally {
      savingMasjidId = ''
    }
  }

  async function unfollow(follow: MyMasjidFollow) {
    if (savingMasjidId) return
    actionError = ''
    statusMessage = ''
    savingMasjidId = follow.masjidId
    try {
      await apiFetch<{ masjidId: string; unfollowed: boolean }>(
        `/v1/me/follows/${follow.masjidId}`,
        { method: 'DELETE' },
      )
      follows = follows.filter((item) => item.masjidId !== follow.masjidId)
      statusMessage = `You are no longer following ${follow.name}.`
    } catch (error) {
      actionError = error instanceof Error ? error.message : 'This masjid could not be unfollowed.'
    } finally {
      savingMasjidId = ''
    }
  }

  onMount(() => {
    void loadFollows()
  })
</script>

<svelte:head>
  <title>Followed masjids — Open Masjid Network</title>
  <meta
    name="description"
    content="Manage the masjids you follow and choose which public event and community-need emails you receive."
  />
</svelte:head>

<section class="following-page">
  <div class="container">
    <header class="page-heading">
      <p class="eyebrow">Your community</p>
      <h1>Followed masjids</h1>
      <p class="muted">
        Keep the masjids you care about in one place. Email alerts are optional and start off until you choose them.
      </p>
    </header>

    {#if loading}
      <div class="state-card" aria-live="polite" data-testid="following-loading">
        <span class="loading-mark" aria-hidden="true"></span>
        <p>Loading your followed masjids…</p>
      </div>
    {:else if signedOut}
      <div class="state-card" data-testid="following-signed-out">
        <Mascot variant="badge" size={48} />
        <div>
          <h2>Sign in to follow masjids</h2>
          <p class="muted">Follow a masjid to keep it here and choose the updates you want.</p>
          <a href="/account?next=%2Ffollowing" class="btn btn-primary">Sign in or create an account</a>
        </div>
      </div>
    {:else if pageError}
      <div class="state-card" role="alert" data-testid="following-error">
        <div>
          <h2>Your list could not load</h2>
          <p class="muted">{pageError}</p>
          <button type="button" class="btn btn-primary" onclick={() => void loadFollows()}>Try again</button>
        </div>
      </div>
    {:else if follows.length === 0}
      <div class="state-card" data-testid="following-empty">
        <Mascot variant="badge" size={48} />
        <div>
          <h2>No followed masjids yet</h2>
          <p class="muted">Visit a masjid profile or the directory to follow the communities you care about.</p>
          <a href="/masjids" class="btn btn-primary">Explore the masjid directory</a>
        </div>
      </div>
    {:else}
      <div class="list-intro">
        <p><strong>{follows.length}</strong> {follows.length === 1 ? 'masjid' : 'masjids'} followed</p>
        <p class="muted">Only public post details are emailed, and only to verified email accounts.</p>
      </div>

      {#if actionError}
        <p class="action-message error-message" role="alert" data-testid="following-action-error">{actionError}</p>
      {/if}
      {#if statusMessage}
        <p class="action-message success-message" role="status" data-testid="following-action-success">{statusMessage}</p>
      {/if}

      <ul class="follow-list" aria-label="Your followed masjids">
        {#each follows as follow (follow.masjidId)}
          <li class="follow-card panel" data-testid="followed-masjid-{follow.masjidId}">
            <a class="follow-image" href="/masjid/{follow.slug}" aria-label="View {follow.name}">
              {#if follow.imageUrl}
                <img src={follow.imageUrl} alt="" loading="lazy" />
              {:else}
                <Mascot variant="badge" size={44} />
              {/if}
            </a>
            <div class="follow-main">
              <div class="follow-title-row">
                <h2><a href="/masjid/{follow.slug}">{follow.name}</a></h2>
                {#if follow.status === 'suspended'}
                  <span class="badge">Unavailable</span>
                {:else if follow.verified}
                  <span class="badge badge-verified">Verified</span>
                {/if}
              </div>
              <p class="muted follow-location"><CountryLocation city={follow.city} country={follow.country} /></p>
              <p class="preference-intro">Choose which public updates you want by email.</p>
              <div class="preferences">
                <label class="preference-option">
                  <input
                    type="checkbox"
                    checked={follow.alertEvents}
                    disabled={savingMasjidId === follow.masjidId}
                    onchange={(event) => void updatePreference(follow, 'alertEvents', (event.currentTarget as HTMLInputElement).checked)}
                    data-testid="follow-events-alert-{follow.masjidId}"
                  />
                  <span>Public events</span>
                </label>
                <label class="preference-option">
                  <input
                    type="checkbox"
                    checked={follow.alertNeeds}
                    disabled={savingMasjidId === follow.masjidId}
                    onchange={(event) => void updatePreference(follow, 'alertNeeds', (event.currentTarget as HTMLInputElement).checked)}
                    data-testid="follow-needs-alert-{follow.masjidId}"
                  />
                  <span>Community needs</span>
                </label>
              </div>
              <div class="follow-actions">
                <a href="/masjid/{follow.slug}" class="text-link">View masjid</a>
                <button
                  type="button"
                  class="btn btn-sm btn-quiet"
                  onclick={() => void unfollow(follow)}
                  disabled={savingMasjidId === follow.masjidId}
                  data-testid="unfollow-masjid-{follow.masjidId}"
                >
                  {savingMasjidId === follow.masjidId ? 'Saving…' : 'Unfollow'}
                </button>
              </div>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</section>

<style>
  .following-page { min-height:70vh; padding:clamp(32px, 5vw, 68px) 0 clamp(52px, 8vw, 92px); background:radial-gradient(ellipse at 86% 0%, rgba(212,232,169,.25), transparent 28rem),var(--color-paper); }
  .page-heading { max-width:760px; margin-bottom:var(--space-xl); }
  .eyebrow { color:var(--color-accent); font-size:var(--text-xs); font-weight:750; letter-spacing:.12em; text-transform:uppercase; }
  .page-heading h1 { margin-top:var(--space-xs); color:var(--color-forest); font-size:clamp(34px, 5.5vw, 56px); letter-spacing:-.06em; }
  .page-heading > p:last-child { margin-top:var(--space-sm); font-size:var(--text-sm); line-height:1.6; }
  .state-card { display:flex; align-items:center; gap:var(--space-md); min-height:220px; padding:clamp(20px, 4vw, 36px); border:1px solid var(--color-rule); border-radius:var(--radius-lg); background:var(--color-surface); box-shadow:var(--shadow-sm); }
  .state-card h2 { color:var(--color-forest); font-size:var(--text-title); }
  .state-card p { margin:var(--space-xs) 0 var(--space-md); line-height:1.55; }
  .list-intro { display:flex; align-items:baseline; justify-content:space-between; gap:var(--space-md); margin-bottom:var(--space-md); }
  .list-intro p { font-size:var(--text-sm); }
  .list-intro .muted { font-size:var(--text-xs); }
  .action-message { margin:0 0 var(--space-sm); padding:var(--space-sm) var(--space-md); border-radius:var(--radius-sm); font-size:var(--text-sm); }
  .error-message { background:var(--color-amber-soft); color:var(--color-amber); }
  .success-message { background:var(--color-accent-soft); color:var(--color-accent); }
  .follow-list { display:grid; gap:var(--space-md); padding:0; margin:0; list-style:none; }
  .follow-card { display:grid; grid-template-columns:112px minmax(0, 1fr); gap:var(--space-lg); padding:clamp(16px, 3vw, 24px); }
  .follow-image { display:grid; min-height:112px; place-items:center; align-self:start; overflow:hidden; border-radius:var(--radius-md); background:var(--color-accent-soft); color:var(--color-accent); }
  .follow-image img { width:100%; height:112px; object-fit:cover; }
  .follow-main { min-width:0; }
  .follow-title-row { display:flex; align-items:center; flex-wrap:wrap; gap:var(--space-sm); }
  .follow-title-row h2 { min-width:0; color:var(--color-forest); font-size:var(--text-title); overflow-wrap:anywhere; }
  .follow-title-row h2 a { color:inherit; text-decoration:none; }
  .follow-title-row h2 a:hover { text-decoration:underline; text-underline-offset:3px; }
  .follow-location { margin-top:var(--space-2xs); font-size:var(--text-xs); }
  .preference-intro { margin:var(--space-md) 0 var(--space-xs); color:var(--color-ink-2); font-size:var(--text-xs); font-weight:650; }
  .preferences { display:flex; flex-wrap:wrap; gap:var(--space-sm) var(--space-lg); }
  .preference-option { display:inline-flex; align-items:center; gap:8px; min-height:40px; color:var(--color-ink-2); font-size:var(--text-sm); cursor:pointer; }
  .preference-option input { width:18px; height:18px; accent-color:var(--color-forest); }
  .follow-actions { display:flex; align-items:center; justify-content:space-between; gap:var(--space-md); margin-top:var(--space-sm); padding-top:var(--space-sm); border-top:1px solid var(--color-rule); }
  .text-link { color:var(--color-accent); font-size:var(--text-sm); font-weight:700; text-underline-offset:3px; }
  .btn-quiet { min-height:40px; }
  .loading-mark { width:26px; height:26px; border:3px solid var(--color-lime-line); border-top-color:var(--color-forest); border-radius:50%; animation:spin .85s linear infinite; }
  @keyframes spin { to { transform:rotate(360deg); } }
  @media (max-width:620px) {
    .list-intro { align-items:flex-start; flex-direction:column; gap:4px; }
    .follow-card { grid-template-columns:76px minmax(0,1fr); gap:var(--space-md); }
    .follow-image { min-height:76px; }
    .follow-image img { height:76px; }
    .preferences { flex-direction:column; gap:0; }
  }
  @media (prefers-reduced-motion:reduce) { .loading-mark { animation:none; } }
</style>
