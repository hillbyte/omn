export const demoShortcuts =
  import.meta.env.VITE_DEMO_MODE === 'true'
    ? {
        admin: {
          email: 'admin0@openmasjidnetwork.org',
          password: 'OmnJudgeAdmin2026!',
          mfaCode: '482910',
        },
        owner: {
          email: 'masjid0@openmasjidnetwork.org',
          password: 'OmnJudgeOwner2026!',
        },
        volunteer: {
          email: 'volunteer0@openmasjidnetwork.org',
          password: 'OmnJudgeVolunteer2026!',
        },
        donor: {
          email: 'donor0@openmasjidnetwork.org',
          password: 'OmnJudgeDonor2026!',
        },
      }
    : null
