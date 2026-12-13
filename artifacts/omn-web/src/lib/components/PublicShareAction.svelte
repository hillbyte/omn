<script lang="ts">
  let {
    href,
    title,
    text,
  }: {
    href: string
    title: string
    text: string
  } = $props()

  let message = $state('')
  let fallbackUrl = $state('')

  function absoluteUrl() {
    return new URL(href, window.location.origin).toString()
  }

  async function copyLink(url: string) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(url)
      message = 'Link copied. Share it with family and friends.'
      fallbackUrl = ''
    } catch {
      message = 'Sharing and copying are unavailable here. Select the link below to copy it.'
      fallbackUrl = url
    }
  }

  async function sharePage() {
    message = ''
    fallbackUrl = ''
    const url = absoluteUrl()

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text, url })
        message = 'Shared successfully.'
        return
      } catch (error) {
        if (
          error &&
          typeof error === 'object' &&
          'name' in error &&
          error.name === 'AbortError'
        ) {
          message = 'Sharing canceled.'
          return
        }
      }
    }

    await copyLink(url)
  }
</script>

<div class="share-action">
  <button
    type="button"
    class="btn btn-sm"
    onclick={sharePage}
    aria-label="Share this public page"
    data-testid="public-share-button"
  >
    Share
  </button>
  {#if message}
    <p class="share-feedback" role="status" aria-live="polite">{message}</p>
  {/if}
  {#if fallbackUrl}
    <label class="share-fallback">
      <span>Public page link</span>
      <input
        class="input"
        type="url"
        readonly
        value={fallbackUrl}
        onfocus={(event) => event.currentTarget.select()}
        data-testid="public-share-fallback"
      />
    </label>
  {/if}
</div>

<style>
  .share-action {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-xs);
    min-width: 0;
  }

  .share-feedback {
    flex-basis: 100%;
    margin: 0;
    color: var(--color-forest);
    font-size: var(--text-xs);
  }

  .share-fallback {
    display: flex;
    flex-basis: 100%;
    flex-direction: column;
    gap: var(--space-2xs);
    min-width: min(100%, 280px);
    color: var(--color-muted);
    font-size: var(--text-xs);
  }

  .share-fallback .input {
    width: 100%;
    min-width: 0;
  }
</style>
