export const openApiSpec = {
  openapi: '3.1.0',
  info: {
    title: 'Open Masjid Network API',
    version: '1.0.0',
    description:
      'Verified masjid profiles, prayer times, events, Ramadan iftar funds, atomic claims, direct payments, and admin verification.',
  },
  servers: [{ url: '/api', description: 'API base path' }],
  paths: {
    '/healthz': {
      get: { summary: 'Health check', tags: ['system'], responses: { '200': { description: 'OK' } } },
    },
    '/v1/auth/register': {
      post: { summary: 'Register an account pending email verification', tags: ['auth'], responses: { '201': { description: 'Account created; verification email may be sent' } } },
    },
    '/v1/auth/login': {
      post: { summary: 'Sign in (web or admin)', tags: ['auth'], responses: { '200': { description: 'Authenticated' } } },
    },
    '/v1/auth/verify-email': {
      post: { summary: 'Verify an email address with a one-time token', tags: ['auth'], responses: { '200': { description: 'Email verified' }, '400': { description: 'Token invalid or expired' } } },
    },
    '/v1/auth/resend-verification': {
      post: { summary: 'Request another verification email', tags: ['auth'], responses: { '200': { description: 'Request accepted' } } },
    },
    '/v1/auth/request-password-reset': {
      post: { summary: 'Request a password reset email', tags: ['auth'], responses: { '200': { description: 'Request accepted' } } },
    },
    '/v1/auth/confirm-password-reset': {
      post: { summary: 'Reset a password using a one-time token', tags: ['auth'], responses: { '200': { description: 'Password updated and sessions revoked' }, '400': { description: 'Token invalid or expired' } } },
    },
    '/v1/auth/admin/mfa': {
      post: { summary: 'Verify admin MFA code', tags: ['auth'], responses: { '200': { description: 'MFA verified' } } },
    },
    '/v1/auth/me': {
      get: { summary: 'Current session user', tags: ['auth'], responses: { '200': { description: 'Session info' } } },
    },
    '/v1/me/giving': {
      get: {
        summary: 'List the signed-in donor’s private giving history',
        description: 'Returns only the current account’s event contributions and Ramadan claims; payment references are excluded.',
        tags: ['giving'],
        responses: {
          '200': { description: 'Private event contribution and Ramadan claim history' },
          '401': { description: 'Sign-in required' },
        },
      },
    },
    '/v1/me/follows': {
      get: {
        summary: 'List masjids followed by the signed-in user',
        tags: ['follows'],
        responses: {
          '200': { description: 'Followed masjids and private alert preferences' },
          '401': { description: 'Sign-in required' },
        },
      },
      post: {
        summary: 'Follow a masjid with all email alerts off by default',
        tags: ['follows'],
        responses: {
          '201': { description: 'Masjid followed' },
          '401': { description: 'Sign-in required' },
          '404': { description: 'Masjid not found' },
          '409': { description: 'Masjid is not available to follow' },
        },
      },
    },
    '/v1/me/follows/{masjidId}': {
      patch: {
        summary: 'Update the signed-in user’s email alert preferences',
        tags: ['follows'],
        responses: {
          '200': { description: 'Alert preferences updated' },
          '401': { description: 'Sign-in required' },
          '404': { description: 'Follow not found' },
        },
      },
      delete: {
        summary: 'Unfollow a masjid and stop its alerts',
        tags: ['follows'],
        responses: {
          '200': { description: 'Follow removed' },
          '401': { description: 'Sign-in required' },
          '404': { description: 'Follow not found' },
        },
      },
    },
    '/v1/masjids/{id}/invitations': {
      get: { summary: 'List pending manager invitations for an owned masjid', tags: ['masjids'], responses: { '200': { description: 'Pending invitations' } } },
      post: { summary: 'Invite a registered account to manage a masjid', tags: ['masjids'], responses: { '201': { description: 'Invitation created' } } },
    },
    '/v1/masjid-invitations/{id}/accept': {
      post: { summary: 'Accept a manager invitation using the invited account', tags: ['masjids'], responses: { '200': { description: 'Masjid membership accepted' } } },
    },
    '/v1/masjids': {
      get: {
        summary: 'Discover masjids ranked by tonight shortage',
        tags: ['masjids'],
        responses: { '200': { description: 'Paginated masjids with tonight shortage' } },
      },
      post: {
        summary: 'Create a masjid profile',
        tags: ['masjids'],
        responses: { '201': { description: 'Masjid created' } },
      },
    },
    '/v1/masjids/nearby-cities': {
      post: {
        summary: 'Identify a visitor country and list its masjid cities',
        description: 'Called after the visitor chooses Near me. Coordinates are not saved to a profile.',
        tags: ['masjids'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['lat', 'lng'],
                properties: {
                  lat: { type: 'number', minimum: -90, maximum: 90 },
                  lng: { type: 'number', minimum: -180, maximum: 180 },
                },
              },
            },
          },
        },
        responses: {
          '200': { description: 'Detected country and listed cities' },
          '400': { description: 'Invalid location coordinates' },
          '503': { description: 'OpenStreetMap country lookup unavailable' },
        },
      },
    },
    '/v1/masjids/{slug}': {
      get: {
        summary: 'Get masjid profile, prayer times, Night Strip, events, and verified payment methods',
        tags: ['masjids'],
        responses: { '200': { description: 'Masjid detail' } },
      },
    },
    '/v1/masjids/{id}/profile': {
      patch: { summary: 'Update masjid profile details and re-open verification when sensitive fields change', tags: ['masjids'], responses: { '200': { description: 'Profile updated' } } },
    },
    '/v1/masjids/{id}/image': {
      get: { summary: 'Serve the database-validated masjid profile image', tags: ['masjids'], responses: { '200': { description: 'Private-storage image bytes' } } },
    },
    '/v1/masjids/{id}/profile-image': {
      post: { summary: 'Upload or replace a masjid profile image', tags: ['masjids'], responses: { '200': { description: 'Image saved' } } },
      delete: { summary: 'Remove the current masjid profile image', tags: ['masjids'], responses: { '200': { description: 'Image removed' } } },
    },
    '/v1/masjids/{id}/prayer-times': {
      patch: { summary: 'Update masjid jamaat prayer times', tags: ['masjids'], responses: { '200': { description: 'Updated' } } },
    },
    '/v1/masjids/{id}/payment-methods': {
      post: {
        summary: 'Add or update payment method (triggers admin re-verification)',
        tags: ['payment-methods'],
        responses: { '201': { description: 'Pending review' } },
      },
    },
    '/v1/events': {
      get: { summary: 'List public masjid needs with confirmed and pending giving totals', tags: ['events'], responses: { '200': { description: 'Public event funding summaries' } } },
      post: { summary: 'Create event and optional 30-day Ramadan iftar fund', tags: ['events'], responses: { '201': { description: 'Created' } } },
    },
    '/v1/events/{id}': {
      get: { summary: 'Get event detail, giving progress, payment methods, and masjid location', tags: ['events'], responses: { '200': { description: 'Event detail with city and nullable country' } } },
      delete: { summary: 'Archive a need or event while preserving giving records', tags: ['events'], responses: { '200': { description: 'Event archived' } } },
    },
    '/v1/events/{id}/contributions': {
      post: { summary: 'Report a direct transfer for masjid confirmation', tags: ['contributions'], responses: { '201': { description: 'Contribution awaiting confirmation' } } },
    },
    '/v1/funds/days/{dayId}': {
      patch: { summary: 'Edit daily iftar fund target and item needs', tags: ['funds'], responses: { '200': { description: 'Updated' } } },
    },
    '/v1/claims': {
      post: {
        summary: 'Create atomic partial claim (row-locked, never overbooks)',
        tags: ['claims'],
        responses: { '201': { description: 'Claim pledged' } },
      },
    },
    '/v1/claims/{id}/mark-paid': {
      post: { summary: 'Mark direct-payment claim as paid', tags: ['claims'], responses: { '200': { description: 'Marked paid' } } },
    },
    '/v1/claims/{id}/confirm': {
      post: { summary: 'Masjid confirms delivery/receipt (marks gap covered)', tags: ['claims'], responses: { '200': { description: 'Confirmed' } } },
    },
    '/v1/claims/{id}/cancel': {
      post: { summary: 'Cancel or reject a claim and reopen the gap', tags: ['claims'], responses: { '200': { description: 'Cancelled' } } },
    },
    '/v1/masjids/{id}/event-contributions': {
      get: { summary: 'List direct event contributions for an authorized masjid manager', tags: ['contributions'], responses: { '200': { description: 'Event contributions' } } },
    },
    '/v1/event-contributions/{id}/decision': {
      post: { summary: 'Confirm receipt or reject a donor-reported event transfer', tags: ['contributions'], responses: { '200': { description: 'Contribution reviewed' } } },
    },
    '/v1/verification': {
      post: { summary: 'Submit verification case with documents', tags: ['verification'], responses: { '201': { description: 'Submitted' } } },
    },
    '/v1/reports': {
      post: {
        summary: 'Report an existing public masjid profile or active event for moderation',
        tags: ['reports'],
        responses: {
          '201': { description: 'Report accepted for staff review' },
          '400': { description: 'Invalid report details' },
          '404': { description: 'The masjid or event is no longer publicly available' },
        },
      },
    },
    '/v1/admin/overview': {
      get: {
        summary: 'Admin verification queue, payment reviews, reports, and audit log',
        description: 'Report rows include the target name, public page link, and location when the target still exists.',
        tags: ['admin'],
        responses: { '200': { description: 'Admin data' } },
      },
    },
    '/v1/admin/cases/{id}/decision': {
      post: { summary: 'Approve, reject, or request info on a verification case', tags: ['admin'], responses: { '200': { description: 'Decision recorded' } } },
    },
    '/v1/admin/payment-methods/{id}/decision': {
      post: { summary: 'Approve or reject a payment method change', tags: ['admin'], responses: { '200': { description: 'Decision recorded' } } },
    },
    '/v1/admin/masjids/{id}/suspend': {
      post: { summary: 'Suspend or restore a masjid', tags: ['admin'], responses: { '200': { description: 'Updated' } } },
    },
    '/v1/admin/reports/{id}/resolve': {
      post: { summary: 'Resolve or dismiss a report', tags: ['admin'], responses: { '200': { description: 'Resolved' } } },
    },
    '/v1/launchgood/campaigns': {
      get: {
        summary: 'List admin-curated LaunchGood campaigns for public discovery',
        tags: ['launchgood'],
        responses: { '200': { description: 'Featured LaunchGood campaigns with outbound links' } },
      },
    },
    '/v1/admin/launchgood/status': {
      get: {
        summary: 'Admin-only LaunchGood connection, read-scope, and rate-limit status',
        tags: ['admin', 'launchgood'],
        responses: { '200': { description: 'Connection status' } },
      },
    },
    '/v1/admin/launchgood/search': {
      get: {
        summary: 'Admin-only paginated search of public LaunchGood campaigns',
        tags: ['admin', 'launchgood'],
        responses: { '200': { description: 'LaunchGood campaign page' } },
      },
    },
    '/v1/admin/launchgood/featured': {
      get: {
        summary: 'Admin-only list of featured LaunchGood campaigns',
        tags: ['admin', 'launchgood'],
        responses: { '200': { description: 'Featured campaigns' } },
      },
      post: {
        summary: 'Admin-only feature a public LaunchGood campaign on OMN',
        tags: ['admin', 'launchgood'],
        responses: { '201': { description: 'Campaign featured' } },
      },
    },
    '/v1/admin/launchgood/featured/{id}/sync': {
      post: {
        summary: 'Admin-only refresh live LaunchGood stats for a featured campaign',
        tags: ['admin', 'launchgood'],
        responses: { '200': { description: 'Campaign synced' } },
      },
    },
    '/v1/admin/launchgood/featured/{id}': {
      delete: {
        summary: 'Admin-only remove a featured LaunchGood campaign from OMN',
        tags: ['admin', 'launchgood'],
        responses: { '200': { description: 'Campaign removed' } },
      },
    },
  },
}

export const scalarDocsHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Open Masjid Network — API Docs</title>
  </head>
  <body>
    <script id="api-reference" data-url="/api/openapi.json"></script>
    <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
  </body>
</html>`
