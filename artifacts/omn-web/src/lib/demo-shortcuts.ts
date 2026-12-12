export const demoShortcuts =
  import.meta.env.VITE_DEMO_MODE === 'true'
    ? {
        admin: {
          email: 'admin@openmasjid.org',
          password: 'OmnAdmin2026!',
          mfaCode: '482910',
        },
        owner: {
          email: 'manager@masjidebilal.org',
          password: 'OmnManager2026!',
        },
        volunteer: {
          email: 'volunteer@openmasjid.org',
          password: 'OmnVolunteer2026!',
        },
      }
    : null
