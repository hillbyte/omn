<script lang="ts">
  let {
    variant = 'hero',
    size = 160,
  }: {
    variant?: 'hero' | 'mark' | 'badge'
    size?: number
  } = $props()
</script>

{#if variant === 'mark'}
  <!-- Compact brand mark: Noor the Lantern Keeper (strictly 3 colors: paper, ink, pine) -->
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <rect x="3" y="6" width="26" height="23" fill="var(--pine)" stroke="var(--ink)" stroke-width="1.5" />
    <rect x="8" y="3" width="16" height="3" fill="var(--paper)" stroke="var(--ink)" stroke-width="1.5" />
    <rect x="3" y="10" width="26" height="4" fill="var(--paper)" />
    <rect x="9" y="17" width="4" height="5" fill="var(--paper)" />
    <rect x="10.5" y="18.5" width="2" height="2.5" fill="var(--ink)" />
    <rect x="19" y="17" width="4" height="5" fill="var(--paper)" />
    <rect x="20.5" y="18.5" width="2" height="2.5" fill="var(--ink)" />
    <path d="M13 24.5 L15 26 L17 24.5 L19 26" stroke="var(--paper)" stroke-width="1.5" stroke-linecap="square" />
  </svg>
{:else if variant === 'badge'}
  <!-- Small sincerity companion icon -->
  <svg
    width={size}
    height={size}
    viewBox="0 0 40 40"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <rect x="6" y="10" width="28" height="26" fill="var(--pine)" stroke="var(--ink)" stroke-width="1.5" />
    <rect x="13" y="5" width="14" height="5" fill="var(--paper)" stroke="var(--ink)" stroke-width="1.5" />
    <rect x="6" y="15" width="28" height="4" fill="var(--paper)" />
    <rect x="12" y="22" width="5" height="6" fill="var(--paper)" />
    <rect x="14" y="24" width="2.5" height="3" fill="var(--ink)" />
    <rect x="23" y="22" width="5" height="6" fill="var(--paper)" />
    <rect x="25" y="24" width="2.5" height="3" fill="var(--ink)" />
    <path d="M17 31 L20 33 L23 31" stroke="var(--paper)" stroke-width="1.5" />
  </svg>
{:else}
  <!-- Peeking Hero Mascot: Noor, inspired by clean geometric peeking mascot branding -->
  <svg
    width={size}
    height={Math.round(size * 0.72)}
    viewBox="0 0 220 158"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    role="img"
    aria-label="Noor, the Open Masjid Network lantern mascot"
    class="mascot-hero"
  >
    <!-- Subtle top finial / lantern crown -->
    <rect x="96" y="10" width="28" height="10" fill="var(--paper)" stroke="var(--ink)" stroke-width="2" />
    <rect x="106" y="2" width="8" height="8" fill="var(--pine)" stroke="var(--ink)" stroke-width="2" />

    <!-- Main geometric body peeking up -->
    <rect x="44" y="20" width="132" height="138" fill="var(--pine)" stroke="var(--ink)" stroke-width="2" />

    <!-- Signature light architectural band across forehead (paper tone) -->
    <rect x="45" y="38" width="130" height="16" fill="var(--paper)" />
    <line x1="44" y1="38" x2="176" y2="38" stroke="var(--ink)" stroke-width="2" />
    <line x1="44" y1="54" x2="176" y2="54" stroke="var(--ink)" stroke-width="2" />

    <!-- Minimal geometric crescent emblem centered on band -->
    <rect x="104" y="42" width="12" height="8" fill="var(--pine)" />
    <rect x="108" y="42" width="8" height="8" fill="var(--paper)" />

    <!-- Left eye -->
    <rect x="74" y="72" width="24" height="30" fill="var(--paper)" stroke="var(--ink)" stroke-width="2" />
    <rect x="82" y="80" width="12" height="16" fill="var(--ink)" />
    <rect x="85" y="83" width="4" height="4" fill="var(--paper)" />

    <!-- Right eye -->
    <rect x="122" y="72" width="24" height="30" fill="var(--paper)" stroke="var(--ink)" stroke-width="2" />
    <rect x="130" y="80" width="12" height="16" fill="var(--ink)" />
    <rect x="133" y="83" width="4" height="4" fill="var(--paper)" />

    <!-- Friendly calm smile -->
    <path
      d="M96 116 L103 123 L110 116 L117 123 L124 116"
      stroke="var(--paper)"
      stroke-width="2.5"
      stroke-linecap="square"
      stroke-linejoin="miter"
    />

    <!-- Peeking hands resting on the bottom border -->
    <rect x="16" y="132" width="28" height="26" fill="var(--paper)" stroke="var(--ink)" stroke-width="2" />
    <rect x="22" y="140" width="16" height="4" fill="var(--pine)" />

    <rect x="176" y="132" width="28" height="26" fill="var(--paper)" stroke="var(--ink)" stroke-width="2" />
    <rect x="182" y="140" width="16" height="4" fill="var(--pine)" />
  </svg>
{/if}

<style>
  .mascot-hero {
    display: block;
    user-select: none;
  }
</style>
