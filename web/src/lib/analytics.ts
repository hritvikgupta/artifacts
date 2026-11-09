/**
 * Product analytics (PostHog): page views, clicks and session replays from the live site, each
 * signed-in person known by their account. Only tryartifacts.com sends, so local development, the
 * landing page's prerender and the server's own headless renders (both on 127.0.0.1) are not counted.
 */
import { useEffect } from 'react'
import posthog from 'posthog-js'
import { POSTHOG_HOST, POSTHOG_KEY } from '@shared/analytics'
import type { Me } from './api'

const LIVE = ['tryartifacts.com', 'www.tryartifacts.com']
const on = import.meta.env.PROD && typeof window !== 'undefined' && LIVE.includes(window.location.hostname)

if (on) {
  posthog.init(POSTHOG_KEY, {
    api_host: POSTHOG_HOST,
    defaults: '2026-08-30',
    // People are profiles only once signed in; visitors of the landing page and published pages stay anonymous.
    person_profiles: 'identified_only',
  })
}

/** The signed-in person on every event from now on (the server's events use the same id). */
export function useAnalyticsPerson(me: Me | null | undefined) {
  useEffect(() => {
    if (on && me) posthog.identify(me.id, { email: me.email, name: me.name })
  }, [me])
}

/** Signing out: the next person on this browser starts as someone new. */
export function forgetAnalyticsPerson() {
  if (on) posthog.reset()
}
