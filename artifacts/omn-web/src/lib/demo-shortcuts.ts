export const demoShortcuts =
  import.meta.env.VITE_DEMO_MODE === 'true'
    ? {
        admin: {
          email: 'judge-admin@openmasjidnetwork.org',
          password: 'OmnJudgeAdmin2026!',
          mfaCode: '482910',
        },
        owner: {
          email: 'judge-owner@openmasjidnetwork.org',
          password: 'OmnJudgeOwner2026!',
        },
        volunteer: {
          email: 'judge-volunteer@openmasjidnetwork.org',
          password: 'OmnJudgeVolunteer2026!',
        },
      }
    : null
