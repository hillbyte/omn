<script lang="ts">
  let { width = 112, compact = false, officialLink = false, tone = 'default' }: {
    width?: number
    compact?: boolean
    officialLink?: boolean
    tone?: 'default' | 'light'
  } = $props()

  const visualWidth = $derived(Math.round(width * 1.12))
</script>

{#if officialLink}
  <a class="official-link" href="https://www.launchgood.com/" target="_blank" rel="noopener noreferrer" aria-label="Visit the official LaunchGood website">
    <img
      src="https://launchgood.s3.amazonaws.com/static/logos/launchgood-logo-primary.svg"
      alt="LaunchGood"
      width={visualWidth}
      style={`width:${visualWidth}px`}
      class:compact
      class:reversed={tone === 'light'}
    />
  </a>
{:else}
  <img
    src="https://launchgood.s3.amazonaws.com/static/logos/launchgood-logo-primary.svg"
    alt="LaunchGood"
    width={visualWidth}
    style={`width:${visualWidth}px`}
    class:compact
    class:reversed={tone === 'light'}
  />
{/if}

<style>
  a {
    display: inline-flex;
    align-items: center;
    text-decoration: none;
    transition: opacity var(--dur-micro) var(--ease-out);
  }

  a:hover { opacity: 0.78; }

  img {
    display: inline-block;
    height: auto;
    max-width: 100%;
    max-height: 32px;
    vertical-align: middle;
    object-fit: contain;
  }

  img.compact {
    max-height: 22px;
  }

  img.reversed {
    filter: brightness(0) invert(1);
  }
</style>
