<script lang="ts">
  import { page } from '$app/stores'
  import Mascot from '$lib/components/Mascot.svelte'
  import '$lib/styles/tokens.css'

  let { children } = $props()
  const currentPath = $derived($page.url.pathname)
</script>

<div class="app-shell">
  <header class="site-header">
    <div class="container header-inner">
      <a href="/" class="brand">
        <Mascot variant="mark" size={26} />
        <span class="brand-name">Open Masjid</span>
      </a>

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
        <a href="/api/docs" target="_blank" rel="noreferrer" class="nav-link">API</a>
      </nav>

      <div class="header-cta">
        <a href="/dashboard" class="btn btn-primary btn-sm">Register masjid</a>
      </div>
    </div>
  </header>

  <main class="main-content">
    {@render children()}
  </main>

  <footer class="site-footer">
    <div class="container footer-inner">
      <div class="footer-brand">
        <Mascot variant="mark" size={20} />
        <strong>Open Masjid Network</strong>
        <span class="muted">· Direct to verified masjids</span>
      </div>
      <div class="footer-links">
        <a href="/discover">Map</a>
        <a href="/dashboard">Manager</a>
        <a href="/admin">Admin</a>
        <a href="/legal">Trust &amp; privacy</a>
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
    border-bottom: 1px solid var(--line-strong);
    background: var(--paper);
  }

  .header-inner {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: 16px;
    padding-top: 14px;
    padding-bottom: 14px;
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    text-decoration: none;
    color: var(--ink);
  }

  .brand-name {
    font-family: var(--font-serif);
    font-size: 20px;
    font-weight: 600;
    color: var(--ink);
    letter-spacing: -0.01em;
  }

  .nav {
    display: flex;
    align-items: center;
    gap: 24px;
  }

  .nav-link {
    font-size: 14px;
    color: var(--ink-muted);
    text-decoration: none;
    padding-bottom: 2px;
    border-bottom: 2px solid transparent;
  }

  .nav-link:hover {
    color: var(--ink);
  }

  .nav-link.active {
    color: var(--pine);
    border-bottom-color: var(--pine);
    font-weight: 500;
  }

  .header-cta {
    display: flex;
    justify-content: flex-end;
  }

  .main-content {
    flex: 1;
  }

  .site-footer {
    border-top: 1px solid var(--line-strong);
    padding: 20px 0;
    margin-top: 48px;
    font-size: 14px;
  }

  .footer-inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
  }

  .footer-brand {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }

  .footer-links {
    display: flex;
    gap: 18px;
    flex-wrap: wrap;
  }

  @media (max-width: 780px) {
    .header-inner {
      grid-template-columns: 1fr auto;
    }
    .nav {
      grid-column: 1 / -1;
      order: 3;
      gap: 16px;
      padding-top: 8px;
      border-top: 1px solid var(--line);
    }
  }
</style>
