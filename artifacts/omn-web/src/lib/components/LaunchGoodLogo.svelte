<script lang="ts">
  let { width = 112, compact = false }: {
    width?: number
    compact?: boolean
  } = $props()
</script>

<img
  src="https://launchgood.s3.amazonaws.com/static/logos/launchgood-logo-primary.svg"
  alt="LaunchGood"
  width={width}
  style={`width:${width}px`}
  class:compact
/>

<style>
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
