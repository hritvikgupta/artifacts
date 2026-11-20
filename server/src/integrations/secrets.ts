/**
 * The integrations' saved details, encrypted (AES-256-GCM) before they reach the database. The key is
 * ARTIFACTS_SECRET_KEY (32 bytes, base64) when the server sets it; else a key made once and kept beside the database,
 * in its data folder (integrations.key, readable by the server alone), so a copy of folio.db alone opens nothing.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { DATA_DIR } from '../db.ts'

const KEY_FILE = path.join(DATA_DIR, 'integrations.key')
let key: Buffer | undefined

function theKey(): Buffer {
  if (key) return key
  const fromEnv = process.env.ARTIFACTS_SECRET_KEY
  if (fromEnv) {
    const k = Buffer.from(fromEnv, 'base64')
    if (k.length !== 32) throw new Error('ARTIFACTS_SECRET_KEY must be 32 bytes, base64.')
    return (key = k)
  }
  if (!fs.existsSync(KEY_FILE)) {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    // wx: made once, never over one another process made at the same moment.
    try {
      fs.writeFileSync(KEY_FILE, randomBytes(32).toString('base64'), { mode: 0o600, flag: 'wx' })
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
    }
  }
  const k = Buffer.from(fs.readFileSync(KEY_FILE, 'utf8').trim(), 'base64')
  if (k.length !== 32) throw new Error(`${KEY_FILE} does not hold a 32-byte key.`)
  return (key = k)
}

/** A value sealed: v1.<iv>.<tag>.<ciphertext>, base64. */
export function seal(value: unknown): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', theKey(), iv)
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()])
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join('.')
}

/** A sealed value opened; an error when it was changed or sealed with another key. */
export function open<T>(sealed: string): T {
  const [v, iv, tag, data] = sealed.split('.')
  if (v !== 'v1' || !iv || !tag || data === undefined) throw new Error('A saved integration is not in a form this server reads.')
  const decipher = createDecipheriv('aes-256-gcm', theKey(), Buffer.from(iv, 'base64'))
  decipher.setAuthTag(Buffer.from(tag, 'base64'))
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8')) as T
}
