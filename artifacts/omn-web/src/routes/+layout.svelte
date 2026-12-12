<script lang="ts">
  import { page } from '$app/stores'
  import { goto } from '$app/navigation'
  import Mascot from '$lib/components/Mascot.svelte'
  import '$lib/styles/app.css'

  let { children } = $props()
  const currentPath = $derived($page.url.pathname)
  const isWorkspace = $derived(currentPath === '/dashboard' || currentPath.startsWith('/dashboard/') || currentPath === '/admin' || currentPath.startsWith('/admin/'))

  let headerSearch = $state('')
  let mobileMenuOpen = $state(false)

  function submitHeaderSearch(e: SubmitEvent) {
    e.preventDefault()
    const term = headerSearch.trim()
    mobileMenuOpen = false
    if (term) {
      goto(`/discover?q=${encodeURIComponent(term)}`)
    } else {
      goto('/discover')
    }
  }

  function closeMenu() {
    mobileMenuOpen = false
  }
</script>

<div class="app-shell" class:workspace-shell={isWorkspace}>
  {#if !isWorkspace}
  <header class="site-header">
    <div class="container header-inner">
      <a href="/" class="brand" onclick={closeMenu}>
        <Mascot variant="mark" size={32} />
        <span class="brand-name">Open Masjid</span>
      </a>

      <form class="header-search" onsubmit={submitHeaderSearch} role="search" aria-label="Search masjids and campaigns">
        <svg class="search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <input
          type="search"
          bind:value={headerSearch}
          placeholder="Search masjids, cities, or campaigns…"
          aria-label="Search masjids, cities, or campaigns"
        />
      </form>

      <nav class="nav" aria-label="Primary">
        <a href="/" class="nav-link" class:active={currentPath === '/'}>Home</a>
        <a href="/discover" class="nav-link" class:active={currentPath.startsWith('/discover')}>
          Discover
        </a>
        <a href="/dashboard" class="nav-link" class:active={currentPath.startsWith('/dashboard')}>
          Manager
        </a>
        <a href="/admin" class="nav-link" class:active={currentPath.startsWith('/admin')}>
          Admin
        </a>
      </nav>

      <div class="header-cta">
        <a href="/dashboard" class="btn btn-primary btn-sm btn-pill">Register masjid</a>
        <button
          type="button"
          class="menu-toggle"
          aria-expanded={mobileMenuOpen}
          aria-label="Toggle navigation menu"
          onclick={() => (mobileMenuOpen = !mobileMenuOpen)}
        >
          {#if mobileMenuOpen}
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          {:else}
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          {/if}
        </button>
      </div>
    </div>

    {#if mobileMenuOpen}
      <div class="mobile-drawer">
        <div class="container mobile-drawer-inner">
          <form class="mobile-search" onsubmit={submitHeaderSearch} role="search">
            <input
              class="input"
              type="search"
              bind:value={headerSearch}
              placeholder="Search masjids, cities, or campaigns…"
              aria-label="Search masjids, cities, or campaigns"
            />
            <button type="submit" class="btn btn-primary btn-sm btn-pill">Search</button>
          </form>
          <div class="mobile-links">
            <a href="/" class="mobile-link" class:active={currentPath === '/'} onclick={closeMenu}>Home</a>
            <a href="/discover" class="mobile-link" class:active={currentPath.startsWith('/discover')} onclick={closeMenu}>Discover map &amp; campaigns</a>
            <a href="/dashboard" class="mobile-link" class:active={currentPath.startsWith('/dashboard')} onclick={closeMenu}>Masjid manager</a>
            <a href="/admin" class="mobile-link" class:active={currentPath.startsWith('/admin')} onclick={closeMenu}>Staff admin</a>
            <a href="/legal" class="mobile-link" class:active={currentPath.startsWith('/legal')} onclick={closeMenu}>Trust &amp; privacy</a>
          </div>
        </div>
      </div>
    {/if}
  </header>
  {/if}

  <main class="main-content">
    {@render children()}
  </main>

  {#if !isWorkspace}
  <footer class="site-footer">
    <div class="container footer-grid">
      <div class="footer-about">
        <div class="footer-brand">
          <Mascot variant="mark" size={24} />
          <strong>Open Masjid Network</strong>
        </div>
        <p class="muted footer-note">
          Direct community giving to verified masjids. OMN never holds donor funds. Admin-curated LaunchGood campaigns are clearly labeled and link out to LaunchGood for giving.
        </p>
      </div>
      <div class="footer-col">
        <div class="footer-heading">Explore</div>
        <a href="/">Home</a>
        <a href="/discover">Masjid map &amp; campaigns</a>
        <a href="/legal">Trust &amp; privacy</a>
      </div>
      <div class="footer-col">
        <div class="footer-heading">Manage</div>
        <a href="/dashboard">Masjid manager workspace</a>
        <a href="/admin">Staff admin console</a>
        <a href="/api/docs" target="_blank" rel="noreferrer">API reference</a>
      </div>
    </div>
  </footer>
  {/if}
</div>

<style>
  .app-shell {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
  }

  .workspace-shell { background: #edf3ee; }
  .workspace-shell .main-content { min-height: 100dvh; }

  .site-header {
    position: sticky;
    top: 0;
    z-index: var(--z-sticky-nav);
    border-bottom: var(--rule-hair) solid var(--color-rule);
    background: var(--color-surface-glass);
    backdrop-filter: blur(8px);
  }

  .header-inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-md);
    padding-top: var(--space-sm);
    padding-bottom: var(--space-sm);
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: var(--space-sm);
    text-decoration: none;
    color: var(--color-ink);
    flex-shrink: 0;
  }

  .brand:hover {
    text-decoration: none;
    color: var(--color-ink);
  }

  .brand-name {
    font-family: var(--font-display);
    font-size: var(--text-lg);
    font-weight: 700;
    color: var(--color-ink);
    letter-spacing: var(--tracking-display);
    white-space: nowrap;
  }

  .header-search {
    flex: 1;
    max-width: 400px;
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    background: var(--color-paper-2);
    border: var(--rule-hair) solid var(--color-rule);
    border-radius: var(--radius-pill);
    padding: 0 var(--space-md);
    transition: border-color var(--dur-micro) var(--ease-out), background-color var(--dur-micro) var(--ease-out);
  }

  .header-search:focus-within {
    background: var(--color-surface);
    border-color: var(--color-accent);
  }

  .search-icon {
    color: var(--color-muted);
    flex-shrink: 0;
  }

  .header-search input {
    width: 100%;
    min-height: 40px;
    border: none;
    background: transparent;
    padding: var(--space-xs) 0;
    font-family: var(--font-body);
    font-size: var(--text-sm);
    color: var(--color-ink);
    outline: none;
  }

  .header-search input::placeholder {
    color: var(--color-subtle);
  }

  .nav {
    display: flex;
    align-items: center;
    gap: var(--space-lg);
  }

  .nav-link {
    font-size: var(--text-sm);
    font-weight: 500;
    color: var(--color-muted);
    text-decoration: none;
    padding: var(--space-2xs) 0;
    border-bottom: 2px solid transparent;
    white-space: nowrap;
    transition: color var(--dur-micro) var(--ease-out), border-color var(--dur-micro) var(--ease-out);
  }

  .nav-link:hover {
    color: var(--color-ink);
    text-decoration: none;
  }

  .nav-link.active {
    color: var(--color-accent);
    border-bottom-color: var(--color-accent);
  }

  .header-cta {
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    flex-shrink: 0;
  }

  .menu-toggle {
    display: none;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    border: var(--rule-hair) solid var(--color-rule-2);
    border-radius: var(--radius-sm);
    background: var(--color-surface);
    color: var(--color-ink);
    cursor: pointer;
    white-space: nowrap;
  }

  .mobile-drawer {
    border-top: var(--rule-hair) solid var(--color-rule);
    background: var(--color-surface);
    padding: var(--space-md) 0;
  }

  .mobile-drawer-inner {
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
  }

  .mobile-search {
    display: flex;
    gap: var(--space-xs);
  }

  .mobile-links {
    display: flex;
    flex-direction: column;
    gap: var(--space-2xs);
  }

  .mobile-link {
    padding: var(--space-xs) var(--space-sm);
    border-radius: var(--radius-sm);
    text-decoration: none;
    color: var(--color-ink);
    font-size: var(--text-sm);
    font-weight: 500;
  }

  .mobile-link.active {
    background: var(--color-accent-soft);
    color: var(--color-accent);
  }

  .main-content {
    flex: 1;
  }

  .site-footer {
    border-top: var(--rule-hair) solid var(--color-rule);
    background: var(--color-paper-2);
    padding: var(--space-xl) 0;
    margin-top: var(--space-2xl);
  }

  .footer-grid {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--space-xl);
  }

  .footer-brand {
    display: inline-flex;
    align-items: center;
    gap: var(--space-xs);
    font-family: var(--font-display);
    font-size: var(--text-md);
    font-weight: 700;
    color: var(--color-ink);
  }

  .footer-note {
    margin-top: var(--space-sm);
    font-size: var(--text-sm);
    max-width: 44ch;
  }

  .footer-col {
    display: flex;
    flex-direction: column;
    gap: var(--space-xs);
    font-size: var(--text-sm);
  }

  .footer-heading {
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--color-ink);
    margin-bottom: var(--space-2xs);
  }

  .footer-col a {
    color: var(--color-muted);
    text-decoration: none;
  }

  .footer-col a:hover {
    color: var(--color-accent);
    text-decoration: underline;
  }

  @media (max-width: 960px) {
    .header-search {
      display: none;
    }
  }

  @media (max-width: 720px) {
    .nav {
      display: none;
    }
    .menu-toggle {
      display: inline-flex;
    }
    .footer-grid {
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-lg);
    }
  }

  @media (max-width: 380px) {
    .header-inner { gap: var(--space-sm); }
    .brand { gap: var(--space-xs); }
    .brand-name { font-size: var(--text-md); }
    .header-cta > .btn { display: none; }
  }
</style>
