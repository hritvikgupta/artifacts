/**
 * Product analytics (PostHog) for what happens on the server, whoever does it (a person in the app or
 * their agent over MCP): sign-ups, new spaces, new items and publishing. Events carry the person's
 * account id, the same id the web app identifies them by, so both land on one person in PostHog.
 * Only the live server sends (NODE_ENV=production); POSTHOG_HOST points it elsewhere.
 */
import { PostHog } from 'posthog-node'
import { POSTHOG_HOST, POSTHOG_KEY } from '../../shared/analytics.ts'

const client = process.env.NODE_ENV === 'production' ? new PostHog(POSTHOG_KEY, { host: process.env.POSTHOG_HOST || POSTHOG_HOST }) : null

/** An event by a person (`userId`), with what it's about. */
export function track(userId: string, event: string, properties: Record<string, unknown> = {}) {
  client?.capture({ distinctId: userId, event, properties })
}

/** A new account: its person's name and email on their profile, then `signed up`. */
export function trackSignup(user: { id: string; email: string; name: string }, method: 'email' | 'google') {
  client?.identify({ distinctId: user.id, properties: { email: user.email, name: user.name } })
  track(user.id, 'signed up', { method })
}

/** Sends what's waiting, before the process ends. */
export async function flushAnalytics() {
  await client?.shutdown()
}
