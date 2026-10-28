// Probe a live channel: npx tsx scripts/ws-probe.ts <session cookie> <document name>
import { HocuspocusProvider } from '@hocuspocus/provider'

const [cookie, name] = process.argv.slice(2)
const { token } = await (await fetch('http://127.0.0.1:4710/api/ws-token', { headers: { cookie: `folio_session=${cookie}` } })).json()
const provider = new HocuspocusProvider({
  url: 'ws://127.0.0.1:4710/ws',
  name,
  token,
  onAuthenticated: () => console.log('authenticated'),
  onAuthenticationFailed: (e) => console.log('auth failed', e),
  onSynced: () => {
    console.log('synced')
    provider.sendStateless(JSON.stringify({ t: 'hello' }))
  },
  onStateless: ({ payload }) => console.log('stateless', payload.slice(0, 120)),
})
setTimeout(() => process.exit(0), 3000)
