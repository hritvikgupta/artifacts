/**
 * Signing in with Google: OAuth's code flow with PKCE, through Google's own google-auth-library, the ID token
 * checked to be Google's and for our client. The client's ID and secret are GOOGLE_CLIENT_ID and
 * GOOGLE_CLIENT_SECRET (server/.env.local here, Fly secrets live); Google sends people back to
 * PUBLIC_URL/api/auth/google/callback, which the client lists as a redirect URI.
 */
import crypto from 'node:crypto'
import { CodeChallengeMethod, OAuth2Client } from 'google-auth-library'
import { PUBLIC_URL } from './mcp/util.ts'

export const googleReady = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)

const client = () => new OAuth2Client({ clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET, redirectUri: `${PUBLIC_URL}/api/auth/google/callback` })

/** Where to send someone to choose their Google account, and what the callback checks it against. */
export async function googleStart(): Promise<{ url: string; state: string; verifier: string }> {
  const c = client()
  const { codeVerifier, codeChallenge } = await c.generateCodeVerifierAsync()
  const state = crypto.randomBytes(16).toString('base64url')
  const url = c.generateAuthUrl({
    access_type: 'online',
    scope: ['openid', 'email', 'profile'],
    state,
    code_challenge: codeChallenge,
    code_challenge_method: CodeChallengeMethod.S256,
    prompt: 'select_account',
  })
  return { url, state, verifier: codeVerifier }
}

/** Who signed in: the code Google sent back exchanged for an ID token, and the token checked. */
export async function googleFinish(code: string, verifier: string): Promise<{ sub: string; email: string; name: string }> {
  const c = client()
  const { tokens } = await c.getToken({ code, codeVerifier: verifier })
  if (!tokens.id_token) throw new Error('Google sent no ID token.')
  const payload = (await c.verifyIdToken({ idToken: tokens.id_token, audience: process.env.GOOGLE_CLIENT_ID })).getPayload()
  if (!payload?.sub || !payload.email) throw new Error('Google did not say which account this is.')
  if (!payload.email_verified) throw new Error(`Google has not verified ${payload.email} as this account's email.`)
  return { sub: payload.sub, email: payload.email, name: payload.name ?? '' }
}
