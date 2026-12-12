import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createLaunchGoodClient,
  isSafeLaunchGoodUrl,
  LaunchGoodConfigurationError,
  LaunchGoodRateLimitError,
  LaunchGoodUpstreamError,
  sanitizeReadOnlyScopes,
} from './launchgood'

const SAMPLE_CAMPAIGN = {
  id: '456123',
  slug: 'ramadan-meals-bengaluru',
  url: 'https://www.launchgood.com/campaign/ramadan-meals-bengaluru',
  name: 'Ramadan Iftar Meals for Families',
  status: 'active',
  categories: ['food-water', 'mosque-community'],
  goal: { amountMinor: 2500000, currency: 'USD' },
  raised: { amountMinor: 1820000, currency: 'USD' },
  donationCount: 142,
  fundedPercentage: 73,
  daysLeft: 9,
  zakatEligible: true,
  zakatVerified: true,
  country: 'IN',
  location: 'Bengaluru, India',
  imageUrl: 'https://images.launchgood.com/sample.jpg',
  creatorName: 'Community Trust',
  organization: { id: 'org_1', name: 'Community Relief Org' },
}

test('sanitizeReadOnlyScopes strips write scopes and defaults to campaigns:read', () => {
  assert.deepEqual(sanitizeReadOnlyScopes(undefined), ['campaigns:read'])
  assert.deepEqual(sanitizeReadOnlyScopes('campaigns:create donations:read'), ['campaigns:read'])
  assert.deepEqual(
    sanitizeReadOnlyScopes('campaigns:read organizations:read campaigns:create'),
    ['campaigns:read', 'organizations:read'],
  )
})

test('isSafeLaunchGoodUrl only allows https launchgood.com links', () => {
  assert.equal(isSafeLaunchGoodUrl('https://www.launchgood.com/campaign/test'), true)
  assert.equal(isSafeLaunchGoodUrl('https://launchgood.com/v4/campaign/test'), true)
  assert.equal(isSafeLaunchGoodUrl('http://www.launchgood.com/campaign/test'), false)
  assert.equal(isSafeLaunchGoodUrl('https://evil.example/launchgood.com'), false)
  assert.equal(isSafeLaunchGoodUrl('javascript:alert(1)'), false)
})

test('missing credentials fail explicitly with LaunchGoodConfigurationError', async () => {
  const client = createLaunchGoodClient({})
  assert.equal(client.getConnectionStatus().configured, false)
  await assert.rejects(() => client.listCampaigns(), LaunchGoodConfigurationError)
})

test('caches OAuth token until refresh buffer, deduplicates concurrent calls, and never leaks secrets', async () => {
  let clock = 1_700_000_000_000
  let tokenCalls = 0
  let campaignCalls = 0

  const client = createLaunchGoodClient({
    clientId: 'lgc_test_client',
    clientSecret: 'super_secret_do_not_leak',
    scopes: 'campaigns:read campaigns:create',
    now: () => clock,
    fetchImpl: async (input, init) => {
      const url = String(input)
      if (url.endsWith('/oauth/token')) {
        tokenCalls += 1
        assert.equal(init?.method, 'POST')
        const body = String(init?.body ?? '')
        assert.match(body, /grant_type=client_credentials/)
        assert.match(body, /scope=campaigns%3Aread/)
        assert.doesNotMatch(body, /campaigns%3Acreate/)
        return new Response(
          JSON.stringify({ access_token: `tok_${tokenCalls}`, token_type: 'Bearer', expires_in: 900 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      campaignCalls += 1
      return new Response(
        JSON.stringify({
          data: [SAMPLE_CAMPAIGN],
          meta: { limit: 12, offset: 0, hasMore: true, total: 50 },
        }),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'RateLimit-Limit': '100',
            'RateLimit-Remaining': '98',
            'RateLimit-Reset': '1800',
          },
        },
      )
    },
  })

  // Concurrent requests share a single token call
  const [r1, r2] = await Promise.all([client.listCampaigns({ limit: 12, offset: 0 }), client.listCampaigns({ q: 'ramadan' })])
  assert.equal(tokenCalls, 1)
  assert.equal(campaignCalls, 2)
  assert.equal(r1.campaigns.length, 1)
  assert.equal(r1.meta.hasMore, true)
  assert.equal(r2.rateLimit?.remaining, 98)

  const statusJson = JSON.stringify(client.getConnectionStatus())
  assert.doesNotMatch(statusJson, /super_secret_do_not_leak/)
  assert.doesNotMatch(statusJson, /tok_1/)
  assert.equal(client.getConnectionStatus().tokenCached, true)

  // Advance clock into the 60s refresh window -> refreshes token
  clock += 850_000
  await client.listCampaigns({ limit: 12, offset: 12 })
  assert.equal(tokenCalls, 2)
})

test('retries once on 401 and surfaces 429 rate-limit with Retry-After', async () => {
  let tokenCalls = 0
  let apiCalls = 0

  const client = createLaunchGoodClient({
    clientId: 'lgc_test_client',
    clientSecret: 'super_secret_do_not_leak',
    fetchImpl: async (input) => {
      const url = String(input)
      if (url.endsWith('/oauth/token')) {
        tokenCalls += 1
        return new Response(
          JSON.stringify({ access_token: `tok_${tokenCalls}`, expires_in: 900 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      apiCalls += 1
      if (apiCalls === 1) {
        return new Response('', { status: 401 })
      }
      if (apiCalls === 2) {
        return new Response(
          JSON.stringify({ data: [SAMPLE_CAMPAIGN], meta: { limit: 10, offset: 0, hasMore: false } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response('', { status: 429, headers: { 'Retry-After': '45' } })
    },
  })

  const recovered = await client.listCampaigns({ limit: 10, offset: 0 })
  assert.equal(tokenCalls, 2)
  assert.equal(recovered.campaigns.length, 1)

  await assert.rejects(
    () => client.listCampaigns({ limit: 10, offset: 0 }),
    (err: unknown) => {
      assert.ok(err instanceof LaunchGoodRateLimitError)
      assert.equal(err.retryAfterSeconds, 45)
      assert.doesNotMatch(err.message, /super_secret_do_not_leak/)
      return true
    },
  )
})

test('rejects pagination past 9,999 before calling upstream', async () => {
  let called = false
  const client = createLaunchGoodClient({
    clientId: 'lgc_test_client',
    clientSecret: 'secret',
    fetchImpl: async () => {
      called = true
      return new Response('', { status: 200 })
    },
  })

  await assert.rejects(
    () => client.listCampaigns({ limit: 50, offset: 9960 }),
    (err: unknown) => err instanceof LaunchGoodUpstreamError && err.upstreamStatus === 400,
  )
  assert.equal(called, false)
})
