export const demoShortcuts =
  import.meta.env.VITE_DEMO_MODE === 'true'
    ? {
        admin: {
          email: 'judge-admin@openmasjid.org',
          password: 'OmnJudgeAdmin2026!',
          mfaCode: '482910',
        },
        owner: {
          email: 'judge-owner@openmasjid.org',
          password: 'OmnJudgeOwner2026!',
        },
        volunteer: {
          email: 'judge-volunteer@openmasjid.org',
          password: 'OmnJudgeVolunteer2026!',
        },
      }
    : null
