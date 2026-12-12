<script lang="ts">
  let { width = 112, compact = false, officialLink = false }: {
    width?: number
    compact?: boolean
    officialLink?: boolean
  } = $props()
</script>

{#if officialLink}
  <a class="official-link" href="https://www.launchgood.com/" target="_blank" rel="noopener noreferrer" aria-label="Visit the official LaunchGood website">
    <img
      src="https://launchgood.s3.amazonaws.com/static/logos/launchgood-logo-primary.svg"
      alt="LaunchGood"
      width={width}
      style={`width:${width}px`}
      class:compact
    />
  </a>
{:else}
  <img
    src="https://launchgood.s3.amazonaws.com/static/logos/launchgood-logo-primary.svg"
    alt="LaunchGood"
    width={width}
    style={`width:${width}px`}
    class:compact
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
    max-height: 28px;
    vertical-align: middle;
    object-fit: contain;
  }

  img.compact {
    max-height: 19px;
  }
</style>
