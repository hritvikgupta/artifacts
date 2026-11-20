/**
 * A workflow computer's connection cut in the middle of a command's input (Agent37's edge closes its SSH tunnel so, about
 * one create in ten, in the middle of the daemon's upload): the command's write fails at once and its wait answers,
 * instead of both waiting out their bound. AgentRun's SshExec, as patches/@parcha+agentrun-computer+0.1.0-beta.41.patch
 * leaves it, over a real SSH server (ssh2's) on this machine, its TCP cut by a relay in between.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import ssh2 from 'ssh2'

// SshExec is not in the package's exports: its file, found by the package's own (exported) package.json.
const pkg = createRequire(import.meta.url).resolve('@parcha/agentrun-computer/package.json')
const { SshExec } = await import(pathToFileURL(path.join(path.dirname(pkg), 'dist/hosted/ssh-exec.js')).href)

test('a connection cut while a command takes its input: the write fails and the wait answers at once', async () => {
  const hostKey = ssh2.utils.generateKeyPairSync('ed25519').private
  // The machine's sshd: a command that never reads its input, so the channel's window fills and a write waits on it.
  const server = new ssh2.Server({ hostKeys: [hostKey] }, (client) => {
    client.on('error', () => {})
    client.on('authentication', (ctx) => (ctx.method === 'password' && ctx.username === 'root' && ctx.password === 'pw' ? ctx.accept() : ctx.reject(['password'])))
    client.on('session', (accept) => accept().on('exec', (acceptExec) => {
      const channel = acceptExec()
      channel.on('error', () => {})
      channel.pause()
    }))
  })
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  const sshPort = (server.address() as net.AddressInfo).port
  // The tunnel's stand-in: a relay whose sockets are destroyed to cut it.
  const relayed: net.Socket[] = []
  const relay = net.createServer((inner) => {
    const outer = net.connect(sshPort, '127.0.0.1')
    relayed.push(inner, outer)
    inner.on('error', () => {}).pipe(outer.on('error', () => {})).pipe(inner)
  })
  await new Promise<void>((ok) => relay.listen(0, '127.0.0.1', ok))
  const relayPort = (relay.address() as net.AddressInfo).port
  const exec = new SshExec({
    ssh2,
    loginOf: () => ({ username: 'root', password: 'pw' }),
    tunnelOf: () => {
      const duplex = net.connect(relayPort, '127.0.0.1')
      return { duplex, opened: new Promise<void>((ok, fail) => duplex.once('connect', ok).once('error', fail)), host: `127.0.0.1:${relayPort}` }
    },
  })
  try {
    const proc = await exec.exec('m1', ['sh', '-c', 'cat > /dev/null'], { timeoutMs: 10_000 })
    const writing = proc.write(new Uint8Array(8 * 1024 * 1024))
    const outcome = writing.then(() => 'written', (err: Error) => `failed: ${err.message}`)
    await new Promise((ok) => setTimeout(ok, 500))
    assert.equal(await Promise.race([outcome, new Promise((ok) => setTimeout(() => ok('waiting'), 50))]), 'waiting', 'the write waits on the full window before the cut')
    const cut = Date.now()
    for (const s of relayed) s.destroy()
    assert.match(String(await Promise.race([outcome, new Promise((ok) => setTimeout(() => ok('still waiting 5 s after the cut'), 5_000))])), /^failed: the process has ended/)
    assert.equal(await Promise.race([proc.wait(), new Promise((ok) => setTimeout(() => ok('no answer'), 5_000))]), -1)
    assert.ok(Date.now() - cut < 2_000, `answered ${Date.now() - cut} ms after the cut`)
  } finally {
    exec.closeAll('m1')
    for (const s of relayed) s.destroy()
    relay.close()
    server.close()
  }
})
