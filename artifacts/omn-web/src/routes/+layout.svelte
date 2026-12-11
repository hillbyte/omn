<script lang="ts">
  import { page } from '$app/stores'
  import { onMount } from 'svelte'
  import '$lib/styles/tokens.css'

  let { children } = $props()
  let theme = $state<'light' | 'dark'>('light')

  onMount(() => {
    const saved = localStorage.getItem('omn-theme')
    if (saved === 'dark' || saved === 'light') {
      theme = saved
      document.documentElement.setAttribute('data-theme', theme)
    }
  })

  function toggleTheme() {
    theme = theme === 'light' ? 'dark' : 'light'
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem('omn-theme', theme)
  }

  const currentPath = $derived($page.url.pathname)
</script>

<div class="app-shell">
  <header class="site-header">
    <div class="container header-inner">
      <a href="/" class="brand">
        <span class="brand-mark" aria-hidden="true"></span>
        <span class="brand-name">Open Masjid Network</span>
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
        <a href="/api/docs" target="_blank" rel="noreferrer" class="nav-link">API docs</a>
        <button type="button" class="btn btn-sm" onclick={toggleTheme}>
          {theme === 'light' ? 'Dark' : 'Light'}
        </button>
      </nav>
    </div>
  </header>

  <main class="main-content">
    {@render children()}
  </main>

  <footer class="site-footer">
    <div class="container footer-inner">
      <div>
        <strong>Open Masjid Network</strong>
        <span class="muted">
          — Verified masjid profiles, prayer times, and Ramadan iftar funds. Platform never holds
          money.
        </span>
      </div>
      <div class="footer-links">
        <a href="/discover">Discover</a>
        <a href="/dashboard">Masjid manager</a>
        <a href="/admin">Staff admin</a>
        <a href="/legal">Terms &amp; privacy</a>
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
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding-top: 14px;
    padding-bottom: 14px;
    flex-wrap: wrap;
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    text-decoration: none;
    color: var(--ink);
  }

  .brand-mark {
    width: 14px;
    height: 14px;
    background: var(--pine);
    border: 1px solid var(--ink);
    display: inline-block;
  }

  .brand-name {
    font-family: var(--font-serif);
    font-size: 20px;
    font-weight: 600;
    color: var(--ink);
  }

  .nav {
    display: flex;
    align-items: center;
    gap: 18px;
    flex-wrap: wrap;
  }

  .nav-link {
    font-size: 14px;
    color: var(--ink);
    text-decoration: none;
    padding-bottom: 2px;
    border-bottom: 2px solid transparent;
  }

  .nav-link:hover {
    color: var(--pine);
  }

  .nav-link.active {
    color: var(--pine);
    border-bottom-color: var(--pine);
    font-weight: 500;
  }

  .main-content {
    flex: 1;
  }

  .site-footer {
    border-top: 1px solid var(--line-strong);
    padding: 24px 0;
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

  .footer-links {
    display: flex;
    gap: 16px;
    flex-wrap: wrap;
  }
</style>
