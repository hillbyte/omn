<script lang="ts">
  import { page } from '$app/stores'
  import { goto } from '$app/navigation'
  import Mascot from '$lib/components/Mascot.svelte'
  import '$lib/styles/tokens.css'

  let { children } = $props()
  const currentPath = $derived($page.url.pathname)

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

<div class="app-shell">
  <header class="site-header">
    <div class="container header-inner">
      <a href="/" class="brand" onclick={closeMenu}>
        <Mascot variant="mark" size={28} />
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
          placeholder="Search masjids, cities, or campaigns..."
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
              placeholder="Search masjids, cities, or campaigns..."
              aria-label="Search masjids, cities, or campaigns"
            />
            <button type="submit" class="btn btn-primary btn-sm">Search</button>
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

  <main class="main-content">
    {@render children()}
  </main>

  <footer class="site-footer">
    <div class="container footer-grid">
      <div class="footer-about">
        <div class="footer-brand">
          <Mascot variant="mark" size={22} />
          <strong>Open Masjid Network</strong>
        </div>
        <p class="muted footer-note">
          Direct community giving to verified masjids — OMN never holds donor funds. Admin-curated LaunchGood campaigns are clearly labeled and link out to LaunchGood for giving.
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
</div>

<style>
  .app-shell {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
  }

  .site-header {
    position: sticky;
    top: 0;
    z-index: 40;
    border-bottom: 1px solid var(--line);
    background: rgba(255, 255, 255, 0.96);
    backdrop-filter: blur(8px);
  }

  .header-inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    padding-top: 12px;
    padding-bottom: 12px;
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    text-decoration: none;
    color: var(--ink);
    flex-shrink: 0;
  }

  .brand-name {
    font-family: var(--font-serif);
    font-size: 21px;
    font-weight: 600;
    color: var(--ink);
    letter-spacing: -0.015em;
  }

  .header-search {
    flex: 1;
    max-width: 380px;
    display: flex;
    align-items: center;
    gap: 8px;
    background: var(--paper);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-pill);
    padding: 0 14px;
    transition: border-color 140ms ease, box-shadow 140ms ease, background-color 140ms ease;
  }

  .header-search:focus-within {
    background: var(--surface);
    border-color: var(--pine);
    box-shadow: 0 0 0 3px var(--pine-soft);
  }

  .search-icon {
    color: var(--ink-subtle);
    flex-shrink: 0;
  }

  .header-search input {
    width: 100%;
    border: none;
    background: transparent;
    padding: 8px 0;
    font-family: var(--font-sans);
    font-size: 14px;
    color: var(--ink);
    outline: none;
  }

  .header-search input::placeholder {
    color: var(--ink-subtle);
  }

  .nav {
    display: flex;
    align-items: center;
    gap: 22px;
  }

  .nav-link {
    font-size: 14px;
    font-weight: 500;
    color: var(--ink-muted);
    text-decoration: none;
    padding: 4px 0;
    border-bottom: 2px solid transparent;
    transition: color 140ms ease, border-color 140ms ease;
  }

  .nav-link:hover {
    color: var(--ink);
    text-decoration: none;
  }

  .nav-link.active {
    color: var(--pine);
    border-bottom-color: var(--pine);
  }

  .header-cta {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  .menu-toggle {
    display: none;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--ink);
    cursor: pointer;
  }

  .mobile-drawer {
    border-top: 1px solid var(--line);
    background: var(--surface);
    padding: 14px 0 18px;
  }

  .mobile-drawer-inner {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .mobile-search {
    display: flex;
    gap: 8px;
  }

  .mobile-links {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .mobile-link {
    padding: 9px 10px;
    border-radius: var(--radius-sm);
    text-decoration: none;
    color: var(--ink);
    font-size: 15px;
    font-weight: 500;
  }

  .mobile-link.active {
    background: var(--pine-soft);
    color: var(--pine);
  }

  .main-content {
    flex: 1;
  }

  .site-footer {
    border-top: 1px solid var(--line);
    background: var(--surface);
    padding: 36px 0;
    margin-top: 56px;
    font-size: 14px;
  }

  .footer-grid {
    display: grid;
    grid-template-columns: 1.8fr 1fr 1fr;
    gap: 32px;
    align-items: start;
  }

  .footer-brand {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 16px;
  }

  .footer-note {
    margin-top: 10px;
    font-size: 13px;
    line-height: 1.55;
    max-width: 48ch;
  }

  .footer-col {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .footer-heading {
    font-weight: 600;
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--ink-muted);
    margin-bottom: 4px;
  }

  .footer-col a {
    color: var(--ink);
    text-decoration: none;
    font-size: 14px;
  }

  .footer-col a:hover {
    color: var(--pine);
    text-decoration: underline;
  }

  @media (max-width: 960px) {
    .header-search {
      display: none;
    }
    .nav {
      display: none;
    }
    .menu-toggle {
      display: inline-flex;
    }
    .footer-grid {
      grid-template-columns: 1fr;
      gap: 24px;
    }
  }
</style>
