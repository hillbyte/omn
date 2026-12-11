<script lang="ts">
  import QRCode from 'qrcode'
  import { apiFetch, buildUpiUri, formatMoney } from '$lib/api'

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
    onClose,
    onClaimUpdated,
  }: {
    day: ClaimDay
    masjidName: string
    currency?: string
    paymentMethods: VerifiedPayment[]
    paymentsPaused?: boolean
    onClose: () => void
    onClaimUpdated: () => void
  } = $props()

  let kind = $state<'money' | 'meals' | 'water' | 'volunteer'>('money')
  let donorName = $state('')
  let amountMajor = $state(1000)
  let quantity = $state(10)

  $effect(() => {
    const suggested = Math.min(2500, Math.max(500, Math.floor(day.shortageMinor / 100) || 500))
    amountMajor = suggested
  })
  let submitting = $state(false)
  let errorMsg = $state('')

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
      errorMsg = 'Enter your name (first name or family name is enough).'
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
      errorMsg = err instanceof Error ? err.message : 'Could not record claim.'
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
      errorMsg = err instanceof Error ? err.message : 'Could not update claim status.'
    } finally {
      markingPaid = false
    }
  }
</script>

<div class="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Claim night {day.dayNumber}">
  <div class="sheet">
    <div class="sheet-header">
      <div>
        <h3>Night {day.dayNumber} {day.isTonight ? '(Tonight)' : ''}</h3>
        <p class="muted" style="font-size: 14px;">{day.date} — {masjidName}</p>
      </div>
      <button type="button" class="btn btn-sm" onclick={onClose}>Close</button>
    </div>

    <div class="sheet-body">
      <table class="omn-table" style="margin-bottom: 20px;">
        <tbody>
          <tr>
            <td class="muted">Money remaining</td>
            <td class="num" style="text-align: right; font-weight: 500;">
              {formatMoney(day.shortageMinor, currency)} of {formatMoney(day.targetMinor, currency)}
            </td>
          </tr>
          <tr>
            <td class="muted">Meals remaining</td>
            <td class="num" style="text-align: right;">{day.shortageMeals} of {day.needMeals}</td>
          </tr>
          <tr>
            <td class="muted">Water cases remaining</td>
            <td class="num" style="text-align: right;">{day.shortageWater} of {day.needWater}</td>
          </tr>
          <tr>
            <td class="muted">Volunteers remaining</td>
            <td class="num" style="text-align: right;">
              {day.shortageVolunteers} of {day.needVolunteers}
            </td>
          </tr>
        </tbody>
      </table>

      {#if errorMsg}
        <div class="notice" style="margin-bottom: 16px;">
          <strong>[!]</strong>
          <span>{errorMsg}</span>
        </div>
      {/if}

      {#if !createdClaim}
        <form onsubmit={submitClaim} class="claim-form">
          <div class="field">
            <span class="label">What would you like to cover?</span>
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

          {#if kind === 'money' && paymentsPaused}
            <div class="notice">
              <strong>[!]</strong>
              <span>
                Online payment details for this masjid are currently under admin re-verification.
                You can still pledge meals, water, or volunteer time.
              </span>
            </div>
          {:else}
            <div class="field">
              <label class="label" for="donor-name">Your name (minimal donor info)</label>
              <input
                id="donor-name"
                class="input"
                type="text"
                bind:value={donorName}
                placeholder="e.g. Bilal Ahmed"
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
                <span class="muted" style="font-size: 14px;">
                  Claims lock the remaining gap so this night is never overbooked.
                </span>
              </div>
            {:else}
              <div class="field">
                <label class="label" for="qty-input">
                  Quantity ({kind === 'meals'
                    ? 'meal packs'
                    : kind === 'water'
                      ? 'water cases'
                      : 'volunteers'})
                </label>
                <input
                  id="qty-input"
                  class="input num"
                  type="number"
                  min="1"
                  bind:value={quantity}
                  required
                />
              </div>
            {/if}

            <button
              type="submit"
              class="btn btn-primary"
              disabled={submitting || (kind === 'money' && day.shortageMinor === 0)}
            >
              {submitting ? 'Reserving gap...' : 'Reserve this gap'}
            </button>
          {/if}
        </form>
      {:else}
        <div class="notice notice-pine" style="margin-bottom: 16px;">
          <div>
            <strong>
              {createdClaim.status === 'paid'
                ? 'Marked as paid — awaiting masjid confirmation'
                : 'Gap reserved (pledged)'}
            </strong>
            <p style="margin-top: 4px;">
              Open Masjid Network never holds money. Send directly to the masjid's verified account
              below. Until the masjid confirms receipt, this gap displays as funded rather than
              covered.
            </p>
          </div>
        </div>

        {#if createdClaim.kind === 'money' && primaryPayment}
          <div class="panel" style="margin-bottom: 16px;">
            <p class="label" style="margin-bottom: 6px;">{primaryPayment.label}</p>
            {#if primaryPayment.details.upiId}
              <p class="num" style="margin-bottom: 8px;">
                UPI ID: <strong>{primaryPayment.details.upiId}</strong>
              </p>
            {/if}
            {#if primaryPayment.details.accountNumber}
              <p class="num" style="margin-bottom: 8px;">
                {primaryPayment.details.bankName} — A/C {primaryPayment.details.accountNumber} (IFSC
                {primaryPayment.details.ifsc})
              </p>
            {/if}
            {#if qrDataUrl}
              <div style="margin: 12px 0;">
                <img
                  src={qrDataUrl}
                  alt="Verified payment QR generated from masjid payment ID"
                  width="180"
                  height="180"
                  style="border: 1px solid var(--line-strong); display: block;"
                />
                <p class="muted" style="font-size: 14px; margin-top: 4px;">
                  QR generated directly from verified payment ID for {formatMoney(
                    createdClaim.amountMinor,
                    currency,
                  )}.
                </p>
              </div>
            {/if}
          </div>
        {/if}

        {#if createdClaim.status === 'pledged'}
          <div class="claim-form">
            <div class="field">
              <label class="label" for="payment-ref">
                {createdClaim.kind === 'money'
                  ? 'UPI UTR / Bank reference (optional)'
                  : 'Delivery note (optional)'}
              </label>
              <input
                id="payment-ref"
                class="input"
                type="text"
                bind:value={paymentRef}
                placeholder={createdClaim.kind === 'money'
                  ? 'e.g. UTR 609184729101'
                  : 'e.g. Dropping off at 5:30 PM'}
              />
            </div>
            <button type="button" class="btn btn-primary" onclick={markAsPaid} disabled={markingPaid}>
              {markingPaid
                ? 'Updating...'
                : createdClaim.kind === 'money'
                  ? 'I have sent the payment'
                  : 'Mark as ready for delivery'}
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
    background: rgba(16, 21, 18, 0.55);
    display: flex;
    justify-content: flex-end;
    z-index: 1000;
  }

  .sheet {
    width: 100%;
    max-width: 460px;
    height: 100%;
    background: var(--paper);
    border-left: 1px solid var(--line-strong);
    display: flex;
    flex-direction: column;
    overflow-y: auto;
  }

  .sheet-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    padding: 20px 24px;
    border-bottom: 1px solid var(--line-strong);
  }

  .sheet-body {
    padding: 20px 24px;
  }

  .claim-form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .kind-row {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px;
  }
</style>
