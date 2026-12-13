<script lang="ts">
  import { onMount } from 'svelte'
  import { page } from '$app/stores'
  import { afterNavigate, goto } from '$app/navigation'
  import { apiFetch } from '$lib/api'
  import OmnLogo from '$lib/components/OmnLogo.svelte'
  import LaunchGoodLogo from '$lib/components/LaunchGoodLogo.svelte'
  import '$lib/styles/app.css'

  interface CommunityUser {
    name: string
    email: string
  }

  let { children } = $props()
  const currentPath = $derived($page.url.pathname)
  const isWorkspace = $derived(
    currentPath === '/dashboard' ||
      currentPath.startsWith('/dashboard/') ||
      currentPath === '/admin' ||
      currentPath.startsWith('/admin/') ||
      currentPath === '/verify-email' ||
      currentPath === '/forgot-password' ||
      currentPath === '/reset-password',
  )

  let headerSearch = $state('')
  let mobileMenuOpen = $state(false)
  let scrolled = $state(false)
  let workspaceMenuOpen = $state(false)
  let workspaceMenuElement = $state<HTMLDetailsElement | undefined>(undefined)
  let communityUser = $state<CommunityUser | null>(null)

  async function refreshCommunitySession() {
    try {
      const response = await apiFetch<{ user: CommunityUser | null }>('/v1/auth/me?audience=web')
      communityUser = response.data.user
    } catch {
      communityUser = null
    }
  }

  afterNavigate(() => {
    void refreshCommunitySession()
  })

  function submitHeaderSearch(e: SubmitEvent) {
    e.preventDefault()
    const term = headerSearch.trim()
    mobileMenuOpen = false
    if (term) {
      goto(`/masjids?q=${encodeURIComponent(term)}`)
    } else {
      goto('/masjids')
    }
  }

  function closeMenu() {
    mobileMenuOpen = false
  }

  function closeWorkspaceMenu() {
    workspaceMenuOpen = false
  }

  onMount(() => {
    const onScroll = () => {
      scrolled = window.scrollY > 28
    }
    const onDocumentPointerDown = (event: PointerEvent) => {
      if (
        workspaceMenuOpen &&
        workspaceMenuElement &&
        event.target instanceof Node &&
        !workspaceMenuElement.contains(event.target)
      ) {
        closeWorkspaceMenu()
      }
    }
    const onDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && workspaceMenuOpen) {
        closeWorkspaceMenu()
        workspaceMenuElement?.querySelector('summary')?.focus()
      }
    }
    const onAuthChanged = () => {
      void refreshCommunitySession()
    }

    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    document.addEventListener('pointerdown', onDocumentPointerDown)
    document.addEventListener('keydown', onDocumentKeyDown)
    window.addEventListener('omn:auth-changed', onAuthChanged)
    return () => {
      window.removeEventListener('scroll', onScroll)
      document.removeEventListener('pointerdown', onDocumentPointerDown)
      document.removeEventListener('keydown', onDocumentKeyDown)
      window.removeEventListener('omn:auth-changed', onAuthChanged)
    }
  })
</script>

<div class="app-shell" class:workspace-shell={isWorkspace}>
  {#if !isWorkspace}
  <header class="site-header" class:header-scrolled={scrolled}>
    <div class="container header-inner">
      <a href="/" class="brand" onclick={closeMenu} aria-label="Open Masjid Network home">
        <OmnLogo size={44} />
        <span class="brand-name">Open Masjid Network</span>
        <span class="beta-badge">Early beta</span>
      </a>

      <form class="header-search" onsubmit={submitHeaderSearch} role="search" aria-label="Search masjids and cities">
        <svg class="search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <input
          type="search"
          bind:value={headerSearch}
          placeholder="Search masjids or cities…"
          aria-label="Search masjids or cities"
        />
      </form>

      <nav class="nav" aria-label="Primary">
        <a href="/" class="nav-link" class:active={currentPath === '/'}>Home</a>
        <a href="/discover" class="nav-link" class:active={currentPath.startsWith('/discover')}>
          Discover
        </a>
        <a href="/masjids" class="nav-link" class:active={currentPath === '/masjids' || currentPath.startsWith('/masjids/')}>
          Masjid Directory
        </a>
      </nav>

      <div class="header-cta">
        <details
          bind:this={workspaceMenuElement}
          bind:open={workspaceMenuOpen}
          class="workspace-menu"
          data-testid="workspace-menu"
        >
          <summary class="workspace-menu-trigger">
            Workspaces
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </summary>
          <div class="workspace-menu-panel">
            <span class="workspace-menu-label">YOUR ACCOUNT</span>
            <a
              href="/account"
              class="workspace-menu-link"
              class:active={currentPath.startsWith('/account')}
              onclick={closeWorkspaceMenu}
              data-testid="nav-community-account"
            >
              <span>{communityUser ? 'My account' : 'Community account'}</span>
              <small>{communityUser ? communityUser.name : 'Sign in or create an account'}</small>
            </a>
            {#if communityUser}
              <a href="/giving" class="workspace-menu-link" class:active={currentPath.startsWith('/giving')} onclick={closeWorkspaceMenu} data-testid="nav-my-giving">
                <span>My giving</span>
                <small>Check your contribution status</small>
              </a>
              <a href="/following" class="workspace-menu-link" class:active={currentPath.startsWith('/following')} onclick={closeWorkspaceMenu} data-testid="nav-followed-masjids">
                <span>Followed masjids</span>
                <small>Manage your masjid alerts</small>
              </a>
            {/if}
            <span class="workspace-menu-label">MASJID ACCESS</span>
            <a href="/dashboard" class="workspace-menu-link" class:active={currentPath.startsWith('/dashboard')} onclick={closeWorkspaceMenu}>
              <span>Volunteer workspace</span>
              <small>Accept invitations to help masjids</small>
            </a>
            <a href="/admin" class="workspace-menu-link" class:active={currentPath.startsWith('/admin')} onclick={closeWorkspaceMenu}>
              <span>Staff admin</span>
              <small>OMN operations</small>
            </a>
          </div>
        </details>
        <a
          href="/dashboard"
          class="btn btn-primary btn-sm btn-pill header-register-btn"
        >
          <span>Register a masjid</span>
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
              placeholder="Search masjids or cities…"
              aria-label="Search masjids or cities"
            />
            <button type="submit" class="btn btn-primary btn-sm btn-pill">Search</button>
          </form>
          <div class="mobile-links">
            <a href="/" class="mobile-link" class:active={currentPath === '/'} onclick={closeMenu}>Home</a>
            <a href="/discover" class="mobile-link" class:active={currentPath.startsWith('/discover')} onclick={closeMenu}>Discover map &amp; campaigns</a>
            <a href="/masjids" class="mobile-link" class:active={currentPath === '/masjids' || currentPath.startsWith('/masjids/')} onclick={closeMenu}>Masjid Directory</a>
            <a href="/account" class="mobile-link" class:active={currentPath.startsWith('/account')} onclick={closeMenu} data-testid="mobile-nav-community-account">Community account</a>
            <a href="/giving" class="mobile-link" class:active={currentPath.startsWith('/giving')} onclick={closeMenu} data-testid="mobile-nav-my-giving">My giving</a>
            <a href="/following" class="mobile-link" class:active={currentPath.startsWith('/following')} onclick={closeMenu} data-testid="mobile-nav-followed-masjids">Followed masjids &amp; alerts</a>
            <a href="/legal" class="mobile-link" class:active={currentPath.startsWith('/legal')} onclick={closeMenu}>Trust &amp; privacy</a>
          </div>
          <div class="mobile-workspaces" aria-label="Workspaces">
            <span class="mobile-workspaces-label">Workspaces</span>
            <a href="/dashboard" class="mobile-link" class:active={currentPath.startsWith('/dashboard')} onclick={closeMenu}>Volunteer workspace</a>
            <a href="/admin" class="mobile-link" class:active={currentPath.startsWith('/admin')} onclick={closeMenu}>Staff admin</a>
          </div>
          <a href="/dashboard" class="btn btn-lime btn-pill mobile-register-cta" onclick={closeMenu}>
            Register a masjid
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
            <OmnLogo size={34} tone="lime" />
            <strong>Open Masjid Network</strong>
          </div>
          <p class="footer-note">
            Direct community giving to verified masjids. OMN never holds donor funds. Admin-curated
            <span class="footer-logo"><LaunchGoodLogo width={96} officialLink /></span>
            campaigns are clearly labeled and link out for giving.
          </p>
        </div>
        <div class="footer-col">
          <div class="footer-heading">Explore</div>
          <a href="/">Home</a>
          <a href="/discover">Masjid map &amp; campaigns</a>
          <a href="/masjids">Masjid Directory</a>
          <a href="/following">Followed masjids &amp; alerts</a>
          <a href="/legal">Trust &amp; privacy</a>
        </div>
        <div class="footer-col">
          <div class="footer-heading">Manage</div>
          <a href="/dashboard">Volunteer workspace</a>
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

  .workspace-shell { background: var(--color-paper-2); }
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
    gap: 10px;
    text-decoration: none;
    color: var(--color-forest);
    flex-shrink: 0;
  }

  .brand:hover {
    text-decoration: none;
  }

  .brand-name {
    font-family: var(--font-display);
    font-size: clamp(0.9rem, 1.25vw, 1.1rem);
    font-weight: 800;
    color: var(--color-forest);
    letter-spacing: -0.035em;
    white-space: nowrap;
    transition: color var(--dur-short) var(--ease-out), transform var(--dur-short) var(--ease-out);
  }

  .brand:hover .brand-name { color: var(--color-accent); }

  .beta-badge {
    display: inline-flex;
    align-items: center;
    border: 1px solid #d3dfb6;
    border-radius: var(--radius-pill);
    padding: 4px 9px;
    background: #eef4dd;
    color: #355e3c;
    font-size: 0.65rem;
    font-weight: 700;
    line-height: 1;
    white-space: nowrap;
    letter-spacing: 0.01em;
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

  .header-search:focus-within {
    border-color: var(--color-forest);
    box-shadow: 0 0 0 3px rgba(212, 232, 169, 0.48);
  }

  .search-icon {
    color: var(--color-muted);
    flex-shrink: 0;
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

  .header-search input::placeholder {
    color: var(--color-subtle);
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

  .workspace-menu {
    position: relative;
    flex-shrink: 0;
  }

  .workspace-menu-trigger {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 38px;
    padding: 7px 12px;
    border: 1px solid var(--color-lime-line);
    border-radius: var(--radius-pill);
    background: var(--color-lime-soft);
    color: var(--color-forest);
    font-size: var(--text-xs);
    font-weight: 700;
    cursor: pointer;
    list-style: none;
    transition: background-color var(--dur-micro) var(--ease-out), border-color var(--dur-micro) var(--ease-out);
  }

  .workspace-menu-trigger::-webkit-details-marker { display: none; }
  .workspace-menu-trigger:hover { background: var(--color-lime); border-color: var(--color-lime-line); }
  .workspace-menu[open] .workspace-menu-trigger { background: var(--color-forest); color: var(--color-lime); border-color: var(--color-forest); }

  .workspace-menu-panel {
    position: absolute;
    z-index: var(--z-dropdown);
    top: calc(100% + 10px);
    right: 0;
    display: grid;
    width: 236px;
    padding: 10px;
    border: 1px solid var(--color-rule);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    box-shadow: var(--shadow-md);
  }

  .workspace-menu-label {
    padding: 7px 10px 8px;
    color: var(--color-subtle);
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.12em;
  }

  .workspace-menu-link {
    display: grid;
    gap: 3px;
    padding: 10px;
    border-radius: var(--radius-sm);
    color: var(--color-forest);
    text-decoration: none;
    transition: background-color var(--dur-micro) var(--ease-out), transform var(--dur-micro) var(--ease-out);
  }

  .workspace-menu-link:hover,
  .workspace-menu-link.active { background: var(--color-lime-soft); text-decoration: none; }
  .workspace-menu-link:hover { transform: translateX(2px); }
  .workspace-menu-link > span { font-size: var(--text-sm); font-weight: 700; }
  .workspace-menu-link > small { color: var(--color-muted); font-size: var(--text-xs); }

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

  .mobile-workspaces {
    display: grid;
    gap: var(--space-2xs);
    padding-top: var(--space-sm);
    border-top: 1px solid var(--color-rule);
  }

  .mobile-workspaces-label {
    padding: 0 var(--space-sm);
    color: var(--color-subtle);
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.12em;
    text-transform: uppercase;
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

  /* Soft moss footer keeps the public site light, with forest as the anchor. */
  .site-footer {
    position: relative;
    background:
      radial-gradient(40% 100% at 88% 0%, rgba(212, 232, 169, 0.48) 0%, transparent 76%),
      linear-gradient(125deg, var(--color-lime-soft), var(--color-paper-2) 62%, #e5eddd);
    color: var(--color-ink);
    padding: var(--space-2xl) 0 var(--space-xl);
    margin-top: var(--space-2xl);
    border-top: 1px solid var(--color-lime-line);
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
    color: var(--color-forest);
    letter-spacing: var(--tracking-display);
  }

  .footer-note {
    margin-top: var(--space-sm);
    font-size: var(--text-sm);
    color: var(--color-muted);
    max-width: 46ch;
    line-height: 1.6;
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
    color: var(--color-forest);
    margin-bottom: var(--space-2xs);
  }

  .footer-col a {
    color: var(--color-muted);
    text-decoration: none;
    transition: color var(--dur-micro) var(--ease-out), transform var(--dur-micro) var(--ease-out);
  }

  .footer-col a:hover {
    color: var(--color-accent);
    text-decoration: none;
  }

  .footer-bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-md);
    flex-wrap: wrap;
    padding-top: var(--space-lg);
    border-top: 1px solid var(--color-lime-line);
    font-size: var(--text-xs);
    color: var(--color-muted);
  }

  .footer-bottom-accent {
    color: var(--color-forest);
    font-weight: 600;
  }

  .footer-logo { display: inline-flex; vertical-align: middle; margin: 0 3px; }

  @media (max-width: 960px) {
    .header-search {
      display: none;
    }
  }

  @media (max-width: 860px) {
    .nav {
      display: none;
    }
    .workspace-menu { display: none; }
    .header-register-btn { display: none; }
    .menu-toggle {
      display: inline-flex;
    }
    .footer-grid {
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-lg);
    }
  }

  @media (max-width: 420px) {
    .header-inner { gap: var(--space-sm); }
    .brand { gap: 8px; }
    .brand-name { font-size: 0.91rem; letter-spacing: -0.045em; }
  }

  @media (prefers-reduced-motion: reduce) {
    .brand-name { transition: none; }
  }
</style>
