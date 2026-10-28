import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider'
import { api } from './api'

let socket: HocuspocusProviderWebsocket | null = null

/** One WebSocket per tab; every space, document and sheet channel shares it. */
function sharedSocket() {
  if (!socket) {
    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`
    socket = new HocuspocusProviderWebsocket({ url })
  }
  return socket
}

const fetchToken = async () => (await api.get<{ token: string }>('/ws-token')).token

export function openChannel(name: string, opts: { onStateless?: (payload: string) => void; onSynced?: () => void } = {}) {
  const provider = new HocuspocusProvider({
    websocketProvider: sharedSocket(),
    name,
    // Each provider gets its own session on the shared socket, so a remount never collides with the old one.
    sessionAwareness: true,
    token: fetchToken,
    onStateless: ({ payload }) => opts.onStateless?.(payload),
    onSynced: () => opts.onSynced?.(),
  })
  provider.attach()
  return provider
}
