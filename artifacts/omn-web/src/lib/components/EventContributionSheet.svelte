<script lang="ts">
  import QRCode from 'qrcode'
  import { apiFetch, buildUpiUri, formatMoney } from '$lib/api'
  import { paymentMethodTypeLabel } from '$lib/payment-methods'

  interface PaymentMethod {
    id: string
    type: string
    label: string
    details: {
      upiId?: string
      payeeName?: string
      accountName?: string
      accountNumber?: string
      ifsc?: string
      bankName?: string
      paymentUrl?: string
    }
  }

  let {
    eventId,
    eventTitle,
    masjidName,
    currency,
    paymentMethods,
    paymentsPaused,
    initialPaymentMethodId = '',
    onClose,
    onContributionSubmitted,
  }: {
    eventId: string
    eventTitle: string
    masjidName: string
    currency: string
    paymentMethods: PaymentMethod[]
    paymentsPaused: boolean
    initialPaymentMethodId?: string
    onClose: () => void
    onContributionSubmitted: () => void
  } = $props()

  let donorName = $state('')
  let amountMajor = $state(500)
  let paymentRef = $state('')
  let selectedPaymentMethodId = $state('')
  let qrDataUrl = $state('')
  let submitting = $state(false)
  let errorMsg = $state('')
  let submitted = $state<{ id: string; amountMinor: number; currency: string } | null>(null)

  const selectedPaymentMethod = $derived(
    paymentMethods.find((method) => method.id === selectedPaymentMethodId) ?? paymentMethods[0] ?? null,
  )

  $effect(() => {
    const currentMethodIsAvailable = paymentMethods.some(
      (method) => method.id === selectedPaymentMethodId,
    )
    if (!currentMethodIsAvailable) {
      const requestedMethodIsAvailable = paymentMethods.some(
        (method) => method.id === initialPaymentMethodId,
      )
      selectedPaymentMethodId = requestedMethodIsAvailable
        ? initialPaymentMethodId
        : paymentMethods[0]?.id ?? ''
    }
  })

  async function updateQr() {
    const method = selectedPaymentMethod
    if (!method?.details.upiId || !Number.isFinite(amountMajor) || amountMajor <= 0) {
      qrDataUrl = ''
      return
    }
    try {
      qrDataUrl = await QRCode.toDataURL(
        buildUpiUri(
          method.details.upiId,
          method.details.payeeName ?? masjidName,
          Math.round(amountMajor * 100),
          eventTitle.slice(0, 80),
        ),
        { width: 192, margin: 1, color: { dark: '#14201B', light: '#FFFFFF' } },
      )
    } catch {
      qrDataUrl = ''
    }
  }

  $effect(() => {
    selectedPaymentMethodId
    amountMajor
    void updateQr()
  })

  async function submitContribution(event: SubmitEvent) {
    event.preventDefault()
    errorMsg = ''
    const amountMinor = Math.round(Number(amountMajor) * 100)
    if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
      errorMsg = 'Enter a valid amount greater than zero.'
      return
    }
    if (!selectedPaymentMethod) {
      errorMsg = 'No approved payment method is available right now.'
      return
    }
    if (paymentRef.trim().length < 2) {
      errorMsg = 'Enter the transfer reference shown by your payment app or bank.'
      return
    }

    submitting = true
    try {
      const response = await apiFetch<{
        contribution: { id: string; amountMinor: number; currency: string }
      }>(`/v1/events/${eventId}/contributions`, {
        method: 'POST',
        body: JSON.stringify({
          donorName: donorName.trim(),
          amountMinor,
          paymentMethodId: selectedPaymentMethod.id,
          paymentRef: paymentRef.trim(),
        }),
      })
      submitted = response.data.contribution
      onContributionSubmitted()
    } catch (error) {
      errorMsg = error instanceof Error ? error.message : 'Could not submit your transfer report.'
    } finally {
      submitting = false
    }
  }
</script>

<div class="sheet-backdrop" role="presentation" onclick={(event) => event.target === event.currentTarget && onClose()}>
  <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="giving-title" tabindex="-1">
    <header class="sheet-header">
      <div>
        <p class="eyebrow">Direct to {masjidName}</p>
        <h2 id="giving-title">Support this need</h2>
        <p class="muted event-title">{eventTitle}</p>
      </div>
      <button type="button" class="btn btn-sm" onclick={onClose}>Close</button>
    </header>

    <div class="sheet-body">
      {#if errorMsg}
        <div class="notice" role="alert"><strong>Notice</strong><span>{errorMsg}</span></div>
      {/if}

      {#if submitted}
        <div class="success-panel">
          <span class="badge badge-verified">Awaiting masjid confirmation</span>
          <h3>{formatMoney(submitted.amountMinor, submitted.currency)} reported</h3>
          <p>
            Your transfer reference has been sent to the masjid. May Allah accept your giving. This amount will appear as raised only after an authorized masjid volunteer confirms receipt.
          </p>
          <p class="muted giving-history-note">
            Signed-in contributions are tracked in <a href="/giving">My Giving</a>. Guest contributions remain available but are not attached to an account.
          </p>
          <a class="btn btn-sm" href="/giving" data-testid="giving-history-link">View My Giving</a>
          <button type="button" class="btn btn-primary" onclick={onClose}>Done</button>
        </div>
      {:else if paymentsPaused || paymentMethods.length === 0}
        <div class="notice">
          <strong>Giving paused</strong>
          <span>
            {paymentsPaused
              ? 'The masjid payment details are being reviewed. Direct contributions are unavailable until OMN staff approve the updated details.'
              : 'This verified masjid has no approved payment method available for this need right now.'}
          </span>
        </div>
      {:else}
        <form class="giving-form" onsubmit={submitContribution}>
          <p class="payment-note">
            Send your contribution using one of the masjid’s approved payment methods below. Then enter the transfer reference so the masjid can confirm receipt.
          </p>
          <p class="giving-history-note" data-testid="giving-history-hint">
            Contributions submitted while signed in appear in <a href="/giving">My Giving</a>. Guest giving still works, but it is not linked to an account.
          </p>

          <div class="field">
            <label class="label" for="giving-method">Approved payment method</label>
            <select id="giving-method" class="input" bind:value={selectedPaymentMethodId}>
              {#each paymentMethods as method (method.id)}
                <option value={method.id}>{paymentMethodTypeLabel(method.type)} · {method.label}</option>
              {/each}
            </select>
          </div>

          {#if selectedPaymentMethod}
            <div class="payment-card">
              <span class="badge badge-verified">{paymentMethodTypeLabel(selectedPaymentMethod.type)}</span>
              <strong>{selectedPaymentMethod.label}</strong>
              {#if selectedPaymentMethod.details.upiId}
                <p class="num">UPI ID: <strong>{selectedPaymentMethod.details.upiId}</strong></p>
                {#if selectedPaymentMethod.details.payeeName}
                  <p class="muted">Payee: {selectedPaymentMethod.details.payeeName}</p>
                {/if}
              {/if}
              {#if selectedPaymentMethod.details.accountNumber}
                <p class="num">
                  {selectedPaymentMethod.details.bankName || 'Bank account'} ·
                  A/C {selectedPaymentMethod.details.accountNumber}
                </p>
                {#if selectedPaymentMethod.details.accountName}
                  <p>Account name: {selectedPaymentMethod.details.accountName}</p>
                {/if}
                {#if selectedPaymentMethod.details.ifsc}
                  <p class="num">IFSC: {selectedPaymentMethod.details.ifsc}</p>
                {/if}
              {/if}
              {#if selectedPaymentMethod.details.paymentUrl}
                <a href={selectedPaymentMethod.details.paymentUrl} target="_blank" rel="noopener noreferrer">
                  Open approved payment link
                </a>
              {/if}
              {#if qrDataUrl}
                <img class="upi-qr" src={qrDataUrl} alt="UPI payment QR for this amount" width="192" height="192" />
              {/if}
            </div>
          {/if}

          <div class="field">
            <label class="label" for="giving-amount">Amount ({currency})</label>
            <input id="giving-amount" class="input num" type="number" min="1" step="0.01" bind:value={amountMajor} required />
          </div>
          <div class="field">
            <label class="label" for="giving-name">Your name</label>
            <input id="giving-name" class="input" bind:value={donorName} minlength="2" maxlength="120" required />
          </div>
          <div class="field">
            <label class="label" for="giving-reference">Transfer reference / UTR</label>
            <input id="giving-reference" class="input" bind:value={paymentRef} minlength="2" maxlength="160" required />
            <p class="muted field-hint">This reference is shared with authorized masjid managers for confirmation.</p>
          </div>

          <button type="submit" class="btn btn-primary" disabled={submitting}>
            {submitting ? 'Submitting…' : 'I sent this contribution'}
          </button>
          <p class="muted legal-note">OMN does not process or hold this payment. Confirmation is recorded by the masjid.</p>
        </form>
      {/if}
    </div>
  </div>
</div>

<style>
  .sheet-backdrop {
    position: fixed;
    inset: 0;
    z-index: var(--z-modal);
    display: flex;
    justify-content: flex-end;
    background: var(--color-backdrop);
  }
  .sheet {
    width: min(100%, 480px);
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    background: var(--color-surface);
    border-left: var(--rule-hair) solid var(--color-rule-2);
  }
  .sheet-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: var(--space-md);
    padding: var(--space-lg);
    border-bottom: var(--rule-hair) solid var(--color-rule);
  }
  .eyebrow { color: var(--color-accent); font-size: var(--text-xs); font-weight: 600; }
  .sheet-header h2 { margin-top: var(--space-2xs); font-size: var(--text-title); }
  .event-title { margin-top: var(--space-2xs); font-size: var(--text-xs); }
  .sheet-body { padding: var(--space-lg); }
  .giving-form { display: flex; flex-direction: column; gap: var(--space-md); }
  .payment-note, .legal-note, .giving-history-note { font-size: var(--text-xs); }
  .giving-history-note { line-height:1.5; }
  .giving-history-note a { color:var(--color-forest); font-weight:700; text-underline-offset:2px; }
  .legal-note { margin-top: calc(var(--space-sm) * -1); }
  .field-hint { font-size: var(--text-2xs); }
  .payment-card, .success-panel {
    display: flex;
    flex-direction: column;
    gap: var(--space-xs);
    padding: var(--space-md);
    border: var(--rule-hair) solid var(--color-rule);
    border-radius: var(--radius-md);
    background: var(--color-paper-2);
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
  }
  .payment-card p { font-size: var(--text-xs); }
  .upi-qr { width: 192px; height: 192px; margin: var(--space-xs) auto 0; }
  .success-panel h3 { font-size: var(--text-title); }
  .success-panel p { font-size: var(--text-sm); }
  @media (max-width: 520px) {
    .sheet-header, .sheet-body { padding: var(--space-md); }
  }
</style>
