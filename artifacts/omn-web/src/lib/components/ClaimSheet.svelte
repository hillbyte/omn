<script lang="ts">
  import QRCode from 'qrcode'
  import { apiFetch, buildUpiUri, formatMoney } from '$lib/api'
  import Mascot from '$lib/components/Mascot.svelte'

  export interface ClaimDay {
    id: string
    dayNumber: number
    date: string
    isTonight: boolean
    targetMinor: number
    confirmedMinor: number
    fundedMinor: number
    shortageMinor: number
    needMeals: number
    shortageMeals: number
    needWater: number
    shortageWater: number
    needVolunteers: number
    shortageVolunteers: number
    confirmedPct: number
    fundedPct: number
  }

  export interface VerifiedPayment {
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
    day,
    masjidName,
    currency = 'INR',
    paymentMethods = [],
    paymentsPaused = false,
    hasApprovedPaymentMethods = true,
    onClose,
    onClaimUpdated,
  }: {
    day: ClaimDay
    masjidName: string
    currency?: string
    paymentMethods: VerifiedPayment[]
    paymentsPaused?: boolean
    hasApprovedPaymentMethods?: boolean
    onClose: () => void
    onClaimUpdated: () => void
  } = $props()

  let kind = $state<'money' | 'meals' | 'water' | 'volunteer'>('money')
  let donorName = $state('')
  let amountMajor = $state(1000)
  let quantity = $state(10)
  let submitting = $state(false)
  let errorMsg = $state('')

  $effect(() => {
    amountMajor = Math.min(2500, Math.max(500, Math.floor(day.shortageMinor / 100) || 500))
  })

  let createdClaim = $state<{
    id: string
    status: string
    kind: string
    amountMinor: number
    quantity: number
  } | null>(null)

  let paymentRef = $state('')
  let qrDataUrl = $state('')
  let markingPaid = $state(false)

  const primaryPayment = $derived(paymentMethods[0] ?? null)

  async function generatePaymentQr(amountMinor: number) {
    if (!primaryPayment) return
    let payload = ''
    if (primaryPayment.type === 'upi' && primaryPayment.details.upiId) {
      payload = buildUpiUri(
        primaryPayment.details.upiId,
        primaryPayment.details.payeeName ?? masjidName,
        amountMinor,
        `OMN Night ${day.dayNumber}`,
      )
    } else if (primaryPayment.details.paymentUrl) {
      payload = primaryPayment.details.paymentUrl
    } else if (primaryPayment.details.accountNumber) {
      payload = `Account: ${primaryPayment.details.accountName ?? masjidName} | A/C: ${primaryPayment.details.accountNumber} | IFSC: ${primaryPayment.details.ifsc ?? ''}`
    }
    if (payload) {
      qrDataUrl = await QRCode.toDataURL(payload, {
        width: 196,
        margin: 1,
        color: { dark: '#14201B', light: '#F7F6F2' },
      })
    }
  }

  async function submitClaim(e: SubmitEvent) {
    e.preventDefault()
    errorMsg = ''
    if (!donorName.trim()) {
      errorMsg = 'Enter your name.'
      return
    }
    submitting = true
    try {
      const payload = {
        fundDayId: day.id,
        donorName: donorName.trim(),
        kind,
        amountMinor: kind === 'money' ? Math.round(amountMajor * 100) : 0,
        quantity: kind === 'money' ? 0 : Math.round(quantity),
        currency,
        paymentProvider: 'direct',
      }
      const res = await apiFetch<{
        claim: { id: string; status: string; kind: string; amountMinor: number; quantity: number }
      }>('/v1/claims', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      createdClaim = res.data.claim
      if (kind === 'money') {
        await generatePaymentQr(res.data.claim.amountMinor)
      }
      onClaimUpdated()
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Could not reserve gap.'
    } finally {
      submitting = false
    }
  }

  async function markAsPaid() {
    if (!createdClaim) return
    markingPaid = true
    errorMsg = ''
    try {
      const res = await apiFetch<{
        claim: { id: string; status: string; kind: string; amountMinor: number; quantity: number }
      }>(`/v1/claims/${createdClaim.id}/mark-paid`, {
        method: 'POST',
        body: JSON.stringify({ paymentRef: paymentRef.trim() || undefined }),
      })
      createdClaim = res.data.claim
      onClaimUpdated()
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Could not update status.'
    } finally {
      markingPaid = false
    }
  }
</script>

<div class="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Claim night {day.dayNumber}">
  <div class="sheet">
    <div class="sheet-header">
      <div>
        <h3>Night {day.dayNumber}{day.isTonight ? ' (Tonight)' : ''}</h3>
        <p class="muted" style="font-size: 13px;">{day.date}, {masjidName}</p>
      </div>
      <button type="button" class="btn btn-sm" onclick={onClose}>Close</button>
    </div>

    <div class="sheet-body">
      <div class="sincerity-note">
        <Mascot variant="badge" size={26} />
        <span>Renew your intention. Give sincerely, for the sake of Allah alone.</span>
      </div>
      <p class="giving-history-note" data-testid="giving-history-hint">
        Giving submitted while signed in appears in <a href="/giving">My Giving</a>. Guest giving remains available, but it is not linked to an account.
      </p>

      <table class="omn-table" style="margin-bottom: 18px;">
        <tbody>
          <tr>
            <td class="muted">Money left</td>
            <td class="num" style="text-align: right; font-weight: 600;">
              {formatMoney(day.shortageMinor, currency)}
            </td>
          </tr>
          <tr>
            <td class="muted">Meals / Water / Volunteers left</td>
            <td class="num" style="text-align: right;">
              {day.shortageMeals} / {day.shortageWater} / {day.shortageVolunteers}
            </td>
          </tr>
        </tbody>
      </table>

      {#if errorMsg}
        <div class="notice" style="margin-bottom: 14px;">
          <strong>[!]</strong>
          <span>{errorMsg}</span>
        </div>
      {/if}

      {#if !createdClaim}
        <form onsubmit={submitClaim} class="claim-form">
          <div class="field">
            <span class="label">Contribution</span>
            <div class="kind-row">
              {#each [
                { id: 'money', label: 'Money' },
                { id: 'meals', label: 'Meals' },
                { id: 'water', label: 'Water' },
                { id: 'volunteer', label: 'Volunteer' },
              ] as opt}
                <button
                  type="button"
                  class="btn btn-sm"
                  class:btn-primary={kind === opt.id}
                  onclick={() => (kind = opt.id as typeof kind)}
                >
                  {opt.label}
                </button>
              {/each}
            </div>
          </div>

          {#if kind === 'money' && (paymentsPaused || !hasApprovedPaymentMethods)}
            <div class="notice">
              <strong>[!]</strong>
              <span>
                {paymentsPaused
                  ? 'Payment details are under admin re-verification. Pledge meals, water, or time instead.'
                  : 'No approved payment method is available for money contributions right now. Pledge meals, water, or time instead.'}
              </span>
            </div>
          {:else}
            <div class="field">
              <label class="label" for="donor-name">Your name</label>
              <input
                id="donor-name"
                class="input"
                type="text"
                bind:value={donorName}
                placeholder="First name or family"
                required
              />
            </div>

            {#if kind === 'money'}
              <div class="field">
                <label class="label" for="amount-major">Amount ({currency})</label>
                <input
                  id="amount-major"
                  class="input num"
                  type="number"
                  min="1"
                  max={Math.max(1, Math.floor(day.shortageMinor / 100))}
                  bind:value={amountMajor}
                  required
                />
              </div>
            {:else}
              <div class="field">
                <label class="label" for="qty-input">Quantity</label>
                <input id="qty-input" class="input num" type="number" min="1" bind:value={quantity} required />
              </div>
            {/if}

            <button
              type="submit"
              class="btn btn-primary"
              disabled={submitting || (kind === 'money' && day.shortageMinor === 0)}
            >
              {submitting
                ? 'Setting up...'
                : kind === 'money'
                  ? 'Continue to payment'
                  : 'Reserve gap'}
            </button>
          {/if}
        </form>
      {:else}
        <div class="notice notice-pine" style="margin-bottom: 16px;">
          <div>
            <strong>
              {createdClaim.status === 'paid'
                ? 'Marked paid — awaiting masjid confirmation'
                : 'Gap reserved'}
            </strong>
            <p style="margin-top: 4px; font-size: 13px;">
              Send directly to the verified account below. Shows as funded until the masjid confirms.
            </p>
          </div>
        </div>
        <p class="giving-history-note" style="margin-bottom: 12px;">
          Signed-in giving is tracked in <a href="/giving">My Giving</a>. Guest contributions remain available but are not attached to an account.
        </p>
        <a class="btn btn-sm" href="/giving" style="margin-bottom: 16px;">View My Giving</a>

        {#if createdClaim.kind === 'money' && primaryPayment}
          <div class="panel" style="margin-bottom: 16px;">
            <p class="label" style="margin-bottom: 6px;">{primaryPayment.label}</p>
            {#if primaryPayment.details.upiId}
              <p class="num" style="margin-bottom: 8px;">
                UPI: <strong>{primaryPayment.details.upiId}</strong>
              </p>
            {/if}
            {#if primaryPayment.details.accountNumber}
              <p class="num" style="margin-bottom: 8px;">
                {primaryPayment.details.bankName} · {primaryPayment.details.accountNumber} ({primaryPayment.details.ifsc})
              </p>
            {/if}
            {#if qrDataUrl}
              <img
                src={qrDataUrl}
                alt="Verified payment QR"
                width="176"
                height="176"
                style="border: 1px solid var(--line-strong); display: block; margin-top: 10px;"
              />
            {/if}
          </div>
        {/if}

        {#if createdClaim.status === 'pledged'}
          <div class="claim-form">
            <div class="field">
              <label class="label" for="payment-ref">
                {createdClaim.kind === 'money' ? 'UTR / reference (optional)' : 'Delivery note (optional)'}
              </label>
              <input id="payment-ref" class="input" type="text" bind:value={paymentRef} />
            </div>
            <button type="button" class="btn btn-primary" onclick={markAsPaid} disabled={markingPaid}>
              {markingPaid ? 'Updating...' : createdClaim.kind === 'money' ? 'I have sent payment' : 'Mark ready'}
            </button>
          </div>
        {:else}
          <button type="button" class="btn" onclick={onClose}>Done</button>
        {/if}
      {/if}
    </div>
  </div>
</div>

<style>
  .sheet-backdrop {
    position: fixed;
    inset: 0;
    background: var(--color-backdrop);
    display: flex;
    justify-content: flex-end;
    z-index: var(--z-modal);
  }

  .sheet {
    width: 100%;
    max-width: 440px;
    height: 100%;
    background: var(--color-surface);
    border-left: var(--rule-hair) solid var(--color-rule-2);
    display: flex;
    flex-direction: column;
    overflow-y: auto;
  }

  .sheet-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-sm);
    padding: var(--space-md) var(--space-lg);
    border-bottom: var(--rule-hair) solid var(--color-rule);
  }

  .sheet-body {
    padding: var(--space-md) var(--space-lg);
  }

  .sincerity-note {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    padding: var(--space-sm);
    border: var(--rule-hair) solid var(--color-accent-line);
    border-radius: var(--radius-sm);
    background: var(--color-accent-soft);
    font-size: var(--text-xs);
    margin-bottom: var(--space-md);
  }

  .giving-history-note {
    margin: 0 0 var(--space-md);
    color: var(--color-muted);
    font-size: var(--text-xs);
    line-height: 1.5;
  }

  .giving-history-note a {
    color: var(--color-forest);
    font-weight: 700;
    text-underline-offset: 2px;
  }

  .claim-form {
    display: flex;
    flex-direction: column;
    gap: var(--space-md);
  }

  .kind-row {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-xs);
  }
</style>
