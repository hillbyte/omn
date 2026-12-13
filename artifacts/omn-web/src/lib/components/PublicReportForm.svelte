<script lang="ts">
  import { apiFetch } from '$lib/api'

  type ReportTargetType = 'masjid' | 'event'

  let {
    formId,
    targetType,
    targetId,
    targetName,
    onCancel,
    onSubmitted,
  }: {
    formId: string
    targetType: ReportTargetType
    targetId: string
    targetName: string
    onCancel: () => void
    onSubmitted: () => void
  } = $props()

  const issueReasons = $derived(
    targetType === 'event'
      ? [
          'Event information is inaccurate',
          'Fundraising or payment details need review',
          'Duplicate or cancelled event',
          'Safety or other concern',
        ]
      : [
          'Incorrect location or contact information',
          'Outdated or incorrect payment information',
          'Duplicate or closed masjid listing',
          'Safety or other concern',
        ],
  )

  let reporterName = $state('')
  let reason = $state('')
  let details = $state('')
  let submitting = $state(false)
  let errorMessage = $state('')

  async function submitReport(event: SubmitEvent) {
    event.preventDefault()
    errorMessage = ''
    submitting = true
    try {
      await apiFetch('/v1/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType,
          targetId,
          reporterName: reporterName.trim(),
          reason,
          ...(details.trim() ? { details: details.trim() } : {}),
        }),
      })
      onSubmitted()
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : 'Could not send the report. Please try again.'
    } finally {
      submitting = false
    }
  }
</script>

<form
  id={formId}
  class="panel public-report-form"
  aria-labelledby={`${formId}-title`}
  aria-describedby={`${formId}-guidance`}
  onsubmit={submitReport}
>
  <div class="report-form-heading">
    <div>
      <h2 id={`${formId}-title`}>Report an issue with this {targetType}</h2>
      <p class="muted report-target-name">{targetName}</p>
    </div>
    <button type="button" class="btn btn-sm" onclick={onCancel} disabled={submitting}>Close</button>
  </div>
  <p id={`${formId}-guidance`} class="muted report-guidance">
    Tell OMN staff what needs review. Do not include bank account numbers, passwords, or other private information.
  </p>

  {#if errorMessage}
    <div class="notice" role="alert" data-testid="public-report-error">{errorMessage}</div>
  {/if}

  <div class="report-form-fields">
    <label class="field">
      <span class="label">Your name</span>
      <input
        id={`${formId}-name`}
        class="input"
        type="text"
        bind:value={reporterName}
        autocomplete="name"
        minlength="2"
        maxlength="120"
        required
      />
    </label>
    <label class="field">
      <span class="label">What should we check?</span>
      <select id={`${formId}-reason`} class="input" bind:value={reason} required>
        <option value="" disabled>Choose a reason</option>
        {#each issueReasons as issueReason (issueReason)}
          <option value={issueReason}>{issueReason}</option>
        {/each}
      </select>
    </label>
    <label class="field">
      <span class="label">Details <span class="muted">(optional)</span></span>
      <textarea
        id={`${formId}-details`}
        class="textarea"
        bind:value={details}
        maxlength="1500"
        rows="4"
        placeholder="Share what should be checked."
      ></textarea>
    </label>
  </div>

  <div class="report-form-actions">
    <button
      type="submit"
      class="btn btn-primary btn-sm"
      data-testid="public-report-submit"
      disabled={submitting || reporterName.trim().length < 2 || !reason}
    >
      {submitting ? 'Sending report…' : 'Send report to OMN'}
    </button>
    <button type="button" class="btn btn-sm" onclick={onCancel} disabled={submitting}>Cancel</button>
  </div>
</form>

<style>
  .public-report-form {
    width: min(100%, 620px);
    display: flex;
    flex-direction: column;
    gap: var(--space-md);
    margin-top: var(--space-md);
    padding: clamp(16px, 3vw, 24px);
  }

  .report-form-heading {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-sm);
  }

  .report-form-heading h2 {
    font-size: var(--text-title);
  }

  .report-target-name,
  .report-guidance {
    margin-top: 5px;
    font-size: var(--text-xs);
    line-height: 1.5;
  }

  .report-target-name {
    color: var(--color-forest);
    font-weight: 650;
  }

  .report-form-fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-sm);
  }

  .report-form-fields .field:last-child {
    grid-column: 1 / -1;
  }

  .report-form-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-xs);
  }

  @media (max-width: 560px) {
    .report-form-heading {
      align-items: flex-start;
    }

    .report-form-fields {
      grid-template-columns: minmax(0, 1fr);
    }

    .report-form-fields .field:last-child {
      grid-column: auto;
    }

    .report-form-actions > button {
      min-height: 42px;
    }
  }
</style>
