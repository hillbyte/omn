<script lang="ts">
  import { reveal } from '$lib/actions/reveal'
  import Mascot from '$lib/components/Mascot.svelte'
</script>

<div class="legal-page">
  <section class="legal-hero">
    <div class="container legal-hero-inner">
      <div class="legal-hero-top">
        <Mascot variant="badge" size={44} tone="lime" />
        <span class="legal-eyebrow">Trust &amp; Governance</span>
      </div>
      <h1>Terms, privacy, and <em class="serif-accent legal-lime">trust principles.</em></h1>
      <p class="legal-lead">
        How Open Masjid Network verifies masjids, handles direct donations, and protects personal data.
      </p>
    </div>
  </section>

  <div class="container legal-grid">
    <article class="legal-card" use:reveal={{ delay: 0 }}>
      <span class="legal-num serif-accent">01</span>
      <h2>The platform never holds money</h2>
      <p>
        Every contribution settles directly to the masjid’s verified UPI ID, bank account, or linked
        payment gateway account. Open Masjid Network does not pool, custody, or disburse donor funds.
      </p>
    </article>

    <article class="legal-card" use:reveal={{ delay: 70 }}>
      <span class="legal-num serif-accent">02</span>
      <h2>Honest coverage numbers</h2>
      <p>
        A Ramadan iftar gap is displayed as covered only after an authorized masjid representative
        confirms receipt or delivery. Direct transfers marked paid by a donor display as funded
        (hatched in the Night Strip) until confirmed.
      </p>
    </article>

    <article class="legal-card" use:reveal={{ delay: 140 }}>
      <span class="legal-num serif-accent">03</span>
      <h2>Human verification and privacy</h2>
      <p>
        Masjid phone and WhatsApp numbers remain hidden publicly until OMN staff verify registration
        documents and confirm details by phone call. Verification documents are stored privately for
        staff review only and deleted if a case is rejected. Donors provide a name only.
      </p>
    </article>

    <article class="legal-card" use:reveal={{ delay: 210 }}>
      <span class="legal-num serif-accent">04</span>
      <h2>Re-verification on payment changes</h2>
      <p>
        Whenever a masjid owner submits a new payment method, public payment options pause
        automatically until an admin reviews and approves the change. Every admin decision and
        payment-method update is recorded in an immutable audit log.
      </p>
    </article>
  </div>
</div>

<style>
  .legal-hero {
    background: var(--color-forest);
    color: var(--color-forest-ink);
    padding: var(--space-2xl) 0;
  }

  .legal-hero-inner {
    display: flex;
    flex-direction: column;
    gap: var(--space-sm);
  }

  .legal-hero-top {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
  }

  .legal-eyebrow {
    display: inline-flex;
    padding: 4px 12px;
    border-radius: var(--radius-pill);
    background: rgba(212, 232, 169, 0.17);
    border: 1px solid rgba(212, 232, 169, 0.34);
    color: var(--color-lime);
    font-size: var(--text-xs);
    font-weight: 700;
  }

  .legal-hero h1 {
    color: var(--color-forest-ink);
    max-width: 24ch;
  }

  .legal-lime {
    color: var(--color-lime);
    font-size: 1.06em;
  }

  .legal-lead {
    color: var(--color-forest-muted);
    font-size: var(--text-lead);
    max-width: 58ch;
  }

  .legal-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-lg);
    padding-top: var(--space-2xl);
    padding-bottom: var(--space-xl);
  }

  .legal-card {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 28px;
    border-radius: 22px;
    background: var(--color-surface);
    border: 1px solid var(--color-rule);
    box-shadow: var(--shadow-sm);
    transition: transform var(--dur-short) var(--ease-out), border-color var(--dur-short) var(--ease-out);
  }

  .legal-card:hover {
    transform: translateY(-4px);
    border-color: var(--color-lime-line);
  }

  .legal-num {
    font-size: 2rem;
    line-height: 1;
    color: var(--color-forest);
    background: var(--color-lime);
    width: 48px;
    height: 48px;
    border-radius: 14px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .legal-card h2 {
    font-size: var(--text-title);
    color: var(--color-forest);
  }

  .legal-card p {
    color: var(--color-muted);
    font-size: var(--text-sm);
    line-height: 1.65;
  }

  @media (max-width: 720px) {
    .legal-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
