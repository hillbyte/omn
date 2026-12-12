<script lang="ts">
  import { onMount } from 'svelte'
  import { page } from '$app/stores'
  import { goto } from '$app/navigation'
  import Mascot from '$lib/components/Mascot.svelte'
  import '$lib/styles/app.css'

  let { children } = $props()
  const currentPath = $derived($page.url.pathname)
  const isHome = $derived(currentPath === '/')
  const isWorkspace = $derived(
    currentPath === '/dashboard' ||
      currentPath.startsWith('/dashboard/') ||
      currentPath === '/admin' ||
      currentPath.startsWith('/admin/'),
  )

  let headerSearch = $state('')
  let mobileMenuOpen = $state(false)
  let scrolled = $state(false)

  const darkHeader = $derived(isHome && !scrolled && !mobileMenuOpen)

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

  onMount(() => {
    const onScroll = () => {
      scrolled = window.scrollY > 28
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  })
</script>

<div class="app-shell" class:workspace-shell={isWorkspace}>
  {#if !isWorkspace}
  <header class="site-header" class:header-dark={darkHeader} class:header-scrolled={scrolled}>
    <div class="container header-inner">
      <a href="/" class="brand" onclick={closeMenu}>
        <Mascot variant="mark" size={34} tone={darkHeader ? 'lime' : 'forest'} />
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
        <a
          href="/dashboard"
          class="btn btn-sm btn-pill header-register-btn"
          class:btn-lime={darkHeader}
          class:btn-primary={!darkHeader}
        >
          <span>Register masjid</span>
          <span class="header-cta-dot" aria-hidden="true">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M5 12h14M13 5l7 7-7 7" />
            </svg>
          </span>
        </a>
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
          <a href="/dashboard" class="btn btn-lime btn-pill mobile-register-cta" onclick={closeMenu}>
            Register masjid
          </a>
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
    <div class="container footer-inner">
      <div class="footer-grid">
        <div class="footer-about">
          <div class="footer-brand">
            <Mascot variant="mark" size={28} tone="lime" />
            <strong>Open Masjid Network</strong>
          </div>
          <p class="footer-note">
            Direct community giving to verified masjids. OMN never holds donor funds. Admin-curated LaunchGood campaigns are clearly labeled and link out to LaunchGood for giving.
          </p>
          <div class="footer-pill-row">
            <span class="footer-badge">0% platform fee</span>
            <span class="footer-badge">Human-verified trusts</span>
          </div>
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
      <div class="footer-bottom">
        <span>Open Masjid Network — transparent direct masjid giving.</span>
        <span class="footer-bottom-accent">Built for verified community impact</span>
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
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    transition:
      background-color var(--dur-short) var(--ease-out),
      border-color var(--dur-short) var(--ease-out),
      box-shadow var(--dur-short) var(--ease-out);
  }

  .site-header.header-scrolled {
    box-shadow: var(--shadow-sm);
  }

  .site-header.header-dark {
    background: var(--color-forest);
    border-bottom-color: rgba(196, 246, 98, 0.14);
    box-shadow: none;
  }

  .header-inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-md);
    padding-top: 12px;
    padding-bottom: 12px;
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: var(--space-sm);
    text-decoration: none;
    color: var(--color-forest);
    flex-shrink: 0;
  }

  .brand:hover {
    text-decoration: none;
  }

  .brand-name {
    font-family: var(--font-display);
    font-size: var(--text-lg);
    font-weight: 800;
    color: var(--color-forest);
    letter-spacing: var(--tracking-display);
    white-space: nowrap;
    transition: color var(--dur-short) var(--ease-out);
  }

  .header-dark .brand-name {
    color: var(--color-forest-ink);
  }

  .header-search {
    flex: 1;
    max-width: 360px;
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    background: var(--color-surface);
    border: var(--rule-hair) solid var(--color-rule);
    border-radius: var(--radius-pill);
    padding: 0 var(--space-md);
    transition:
      border-color var(--dur-micro) var(--ease-out),
      background-color var(--dur-micro) var(--ease-out),
      box-shadow var(--dur-micro) var(--ease-out);
  }

  .header-dark .header-search {
    background: rgba(255, 255, 255, 0.08);
    border-color: rgba(255, 255, 255, 0.16);
  }

  .header-search:focus-within {
    border-color: var(--color-forest);
    box-shadow: 0 0 0 3px rgba(196, 246, 98, 0.35);
  }

  .header-dark .header-search:focus-within {
    background: rgba(255, 255, 255, 0.14);
    border-color: var(--color-lime);
    box-shadow: 0 0 0 3px rgba(196, 246, 98, 0.22);
  }

  .search-icon {
    color: var(--color-muted);
    flex-shrink: 0;
  }

  .header-dark .search-icon {
    color: var(--color-forest-muted);
  }

  .header-search input {
    width: 100%;
    min-height: 38px;
    border: none;
    background: transparent;
    padding: var(--space-xs) 0;
    font-family: var(--font-body);
    font-size: var(--text-sm);
    color: var(--color-ink);
    outline: none;
  }

  .header-dark .header-search input {
    color: var(--color-forest-ink);
  }

  .header-search input::placeholder {
    color: var(--color-subtle);
  }

  .header-dark .header-search input::placeholder {
    color: rgba(232, 245, 238, 0.58);
  }

  .nav {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .nav-link {
    font-size: var(--text-sm);
    font-weight: 500;
    color: var(--color-muted);
    text-decoration: none;
    padding: 7px 14px;
    border-radius: var(--radius-pill);
    white-space: nowrap;
    transition:
      color var(--dur-micro) var(--ease-out),
      background-color var(--dur-micro) var(--ease-out);
  }

  .nav-link:hover {
    color: var(--color-forest);
    background: var(--color-paper-2);
    text-decoration: none;
  }

  .nav-link.active {
    color: var(--color-forest);
    background: var(--color-lime-soft);
    font-weight: 600;
  }

  .header-dark .nav-link {
    color: var(--color-forest-muted);
  }

  .header-dark .nav-link:hover {
    color: var(--color-forest-ink);
    background: rgba(255, 255, 255, 0.08);
  }

  .header-dark .nav-link.active {
    color: var(--color-lime);
    background: rgba(196, 246, 98, 0.14);
  }

  .header-cta {
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    flex-shrink: 0;
  }

  .header-register-btn {
    padding-right: 6px;
    padding-left: 14px;
    gap: 8px;
  }

  .header-cta-dot {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: var(--color-lime);
    color: var(--color-forest);
    transition: transform var(--dur-short) var(--ease-out);
  }

  .header-dark .header-cta-dot {
    background: var(--color-forest);
    color: var(--color-lime);
  }

  .header-register-btn:hover .header-cta-dot {
    transform: translateX(2px);
  }

  .menu-toggle {
    display: none;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    border: var(--rule-hair) solid var(--color-rule-2);
    border-radius: var(--radius-pill);
    background: var(--color-surface);
    color: var(--color-forest);
    cursor: pointer;
    white-space: nowrap;
  }

  .header-dark .menu-toggle {
    background: rgba(255, 255, 255, 0.1);
    border-color: rgba(255, 255, 255, 0.22);
    color: var(--color-forest-ink);
  }

  .mobile-drawer {
    border-top: var(--rule-hair) solid var(--color-rule);
    background: var(--color-surface);
    padding: var(--space-md) 0 var(--space-lg);
    box-shadow: var(--shadow-md);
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
    padding: 10px var(--space-sm);
    border-radius: var(--radius-sm);
    text-decoration: none;
    color: var(--color-ink);
    font-size: var(--text-sm);
    font-weight: 500;
  }

  .mobile-link.active {
    background: var(--color-lime-soft);
    color: var(--color-forest);
    font-weight: 600;
  }

  .mobile-register-cta {
    width: 100%;
    margin-top: var(--space-xs);
  }

  .main-content {
    flex: 1;
  }

  /* Deep Forest Sanctuary Footer (30% secondary anchor) */
  .site-footer {
    position: relative;
    background: var(--color-forest);
    color: var(--color-forest-ink);
    padding: var(--space-2xl) 0 var(--space-xl);
    margin-top: var(--space-2xl);
    border-top: 3px solid var(--color-lime);
  }

  .footer-inner {
    display: flex;
    flex-direction: column;
    gap: var(--space-xl);
  }

  .footer-grid {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--space-xl);
  }

  .footer-brand {
    display: inline-flex;
    align-items: center;
    gap: var(--space-sm);
    font-family: var(--font-display);
    font-size: var(--text-lg);
    font-weight: 800;
    color: var(--color-forest-ink);
    letter-spacing: var(--tracking-display);
  }

  .footer-note {
    margin-top: var(--space-sm);
    font-size: var(--text-sm);
    color: var(--color-forest-muted);
    max-width: 46ch;
    line-height: 1.6;
  }

  .footer-pill-row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-xs);
    margin-top: var(--space-md);
  }

  .footer-badge {
    display: inline-flex;
    align-items: center;
    padding: 4px 12px;
    border-radius: var(--radius-pill);
    font-size: var(--text-xs);
    font-weight: 600;
    background: rgba(196, 246, 98, 0.14);
    border: 1px solid rgba(196, 246, 98, 0.28);
    color: var(--color-lime);
  }

  .footer-col {
    display: flex;
    flex-direction: column;
    gap: 10px;
    font-size: var(--text-sm);
  }

  .footer-heading {
    font-size: var(--text-xs);
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--color-lime);
    margin-bottom: var(--space-2xs);
  }

  .footer-col a {
    color: var(--color-forest-muted);
    text-decoration: none;
    transition: color var(--dur-micro) var(--ease-out), transform var(--dur-micro) var(--ease-out);
  }

  .footer-col a:hover {
    color: var(--color-lime);
    text-decoration: none;
  }

  .footer-bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-md);
    flex-wrap: wrap;
    padding-top: var(--space-lg);
    border-top: 1px solid rgba(255, 255, 255, 0.12);
    font-size: var(--text-xs);
    color: rgba(232, 245, 238, 0.62);
  }

  .footer-bottom-accent {
    color: var(--color-lime);
    font-weight: 600;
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
