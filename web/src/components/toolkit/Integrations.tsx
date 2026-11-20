/**
 * Tool kit's integrations (shared/integrations.ts): outside services Artifacts runs itself with details the person
 * gives once: their databases and data warehouses, AWS, Pinecone, Call any API's secrets, and public sources that need
 * none. Connect opens the integration's fields; Save tries them (the server runs a check) and keeps them encrypted. A
 * saved secret is never sent back: left empty on an edit, it stays as it was. Every AWS service uses one AWS sign-in,
 * so connecting one connects them all.
 */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Loader2, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { fieldInUse, INTEGRATION_GROUPS, type IntegrationEntry, type IntegrationField, isSecretField } from '@shared/integrations'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/api'

type Secret = { name: string; value: string }
type Value = string | number | boolean | Secret[]

/** Whether its tools run only once the person connects it (Call any API's secrets are optional). */
const needsConnection = (i: IntegrationEntry) => i.fields.some((f) => f.required)

export function Integrations({ query }: { query: string }) {
  const list = useQuery({ queryKey: ['integrations'], queryFn: () => api.get<{ integrations: IntegrationEntry[] }>('/integrations') })
  const [open, setOpen] = useState<IntegrationEntry | null>(null)
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = (list.data?.integrations ?? []).filter((i) => words.every((w) => `${i.name} ${i.description} ${i.group}`.toLowerCase().includes(w)))
  if (list.isPending) return <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-[4.5rem]" />)}</div>
  if (list.isError) return <p className="mt-3 text-sm text-destructive">{(list.error as Error).message}</p>
  if (!shown.length) return null
  return (
    <>
      {INTEGRATION_GROUPS.map((g) => {
        const inGroup = shown.filter((i) => i.group === g)
        if (!inGroup.length) return null
        return (
          <div key={g} className="mt-4">
            <h3 className="text-xs text-muted-foreground">{g}</h3>
            {g === 'Amazon Web Services' && <p className="mt-0.5 text-xs text-muted-foreground">One AWS sign-in for all of them: connect any one.</p>}
            <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {inGroup.map((i) => (
                <li key={i.id}>
                  <IntegrationCard integration={i} onConnect={() => setOpen(i)} />
                </li>
              ))}
            </ul>
          </div>
        )
      })}
      {open && <ConnectDialog integration={open} onClose={() => setOpen(null)} />}
    </>
  )
}

const toolCount = (n: number) => `${n} ${n === 1 ? 'tool' : 'tools'}`

function IntegrationCard({ integration: i, onConnect }: { integration: IntegrationEntry; onConnect: () => void }) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  async function disconnect() {
    setBusy(true)
    try {
      await api.del(`/integrations/${i.id}`)
      toast.success(i.connectionId === 'aws' ? 'AWS is disconnected' : `${i.name} is disconnected`)
      await queryClient.invalidateQueries({ queryKey: ['integrations'] })
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex h-full flex-col gap-3 rounded-xl border p-3">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg border bg-background">
          <img src={`/apps/${i.id}.svg`} alt="" className="size-[60%] object-contain" loading="lazy" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{i.name}</div>
          <p className="mt-0.5 line-clamp-2 text-xs leading-[1.125rem] text-muted-foreground">{i.description}</p>
        </div>
      </div>
      <div className="mt-auto flex items-center gap-2">
        {!i.fields.length ? (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
            <Check className="size-3.5" /> Ready · {toolCount(i.tools)}, no connection needed
          </span>
        ) : i.connection ? (
          <>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <Check className="size-3.5" /> {needsConnection(i) ? 'Connected' : 'Secrets saved'}
            </span>
            <Button size="xs" variant="ghost" className="ml-auto text-muted-foreground" onClick={onConnect} disabled={busy}>
              Edit
            </Button>
            <Button size="xs" variant="ghost" className="text-muted-foreground" onClick={disconnect} disabled={busy}>
              {busy && <Loader2 className="animate-spin" />} {needsConnection(i) ? 'Disconnect' : 'Clear'}
            </Button>
          </>
        ) : !needsConnection(i) ? (
          <>
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
              <Check className="size-3.5" /> Ready · {toolCount(i.tools)}
            </span>
            <Button size="xs" variant="outline" className="ml-auto" onClick={onConnect}>
              Add secrets
            </Button>
          </>
        ) : (
          <>
            <span className="text-xs text-muted-foreground tabular-nums">{toolCount(i.tools)} · your own details</span>
            <Button size="xs" variant="outline" className="ml-auto" onClick={onConnect}>
              Connect
            </Button>
          </>
        )}
      </div>
    </div>
  )
}

/** A field's starting value: the saved one (never a secret's), else its default. Secrets start as their saved names. */
function startValue(f: IntegrationField, saved: Record<string, string | number | boolean>): Value {
  if (f.type === 'secrets') {
    const names = String(saved[f.id] ?? '').split(',').map((n) => n.trim()).filter(Boolean)
    return names.length ? names.map((name) => ({ name, value: '' })) : [{ name: '', value: '' }]
  }
  if (isSecretField(f)) return ''
  return saved[f.id] ?? f.default ?? ''
}

export function ConnectDialog({ integration: i, onClose }: { integration: IntegrationEntry; onClose: () => void }) {
  const queryClient = useQueryClient()
  const saved = i.connection?.values ?? {}
  const [values, setValues] = useState<Record<string, Value>>(() => Object.fromEntries(i.fields.map((f) => [f.id, startValue(f, saved)])))
  const [busy, setBusy] = useState(false)
  async function save() {
    setBusy(true)
    try {
      const sent = Object.fromEntries(
        i.fields.filter((f) => fieldInUse(f, values)).map((f) => {
          const v = values[f.id]
          return [f.id, Array.isArray(v) ? Object.fromEntries(v.filter((s) => s.name.trim()).map((s) => [s.name.trim(), s.value])) : v]
        }),
      )
      await api.put(`/integrations/${i.id}`, { values: sent })
      toast.success(i.connectionId === 'aws' ? 'AWS is connected' : needsConnection(i) ? `${i.name} is connected` : 'Secrets saved')
      await queryClient.invalidateQueries({ queryKey: ['integrations'] })
      onClose()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const set = (id: string, v: Value) => setValues((was) => ({ ...was, [id]: v }))
  const title = i.connectionId === 'aws' ? 'Connect AWS' : needsConnection(i) ? `Connect ${i.name}` : `${i.name}: secrets`
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {i.connectionId === 'aws'
              ? 'One sign-in for S3, DynamoDB, RDS, Athena, SQS, SES, Lambda, CloudWatch and Textract. Artifacts checks the key with AWS before it saves it, encrypted. Your agents use it; they never see it.'
              : needsConnection(i)
                ? 'Artifacts tries these details before it saves them, encrypted. Your agents use the connection; they never see it.'
                : 'Saved encrypted. Your agents write a secret as {{NAME}}; Artifacts puts its value in when it sends the request, and they never see it.'}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid max-h-[65vh] gap-3 overflow-y-auto px-0.5"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          {i.fields
            .filter((f) => fieldInUse(f, values))
            .map((f) => (
              <FieldInput key={f.id} field={f} value={values[f.id]} secretSaved={!!i.connection && isSecretField(f) && saved[f.id] !== undefined} savedNames={f.type === 'secrets' ? String(saved[f.id] ?? '') : ''} onChange={(v) => set(f.id, v)} />
            ))}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />} {busy ? (i.check ? 'Trying the connection' : 'Saving') : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function FieldInput({ field: f, value, secretSaved, savedNames, onChange }: { field: IntegrationField; value: Value | undefined; secretSaved: boolean; savedNames: string; onChange: (v: Value) => void }) {
  const id = `integration-${f.id}`
  if (f.type === 'boolean')
    return (
      <div className="grid gap-1.5">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor={id}>{f.label}</Label>
          <Switch id={id} checked={value === true} onCheckedChange={(c) => onChange(!!c)} />
        </div>
        {f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>}
      </div>
    )
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>
        {f.label}
        {!f.required && <span className="font-normal text-muted-foreground"> (optional)</span>}
      </Label>
      {f.type === 'secrets' ? (
        <SecretsInput secrets={Array.isArray(value) ? value : []} savedNames={savedNames} onChange={onChange} />
      ) : f.type === 'select' ? (
        <Select value={String(value ?? '')} onValueChange={(v) => onChange(String(v))}>
          <SelectTrigger id={id} className="w-full">
            <SelectValue>{(v: string) => f.options?.find((o) => o.value === v)?.label ?? v}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {f.options?.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : f.type === 'textarea' ? (
        <Textarea id={id} value={String(value ?? '')} placeholder={secretSaved ? 'Saved: leave empty to keep it' : f.placeholder} rows={5} spellCheck={false} className="font-mono text-xs" onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input
          id={id}
          type={f.type === 'password' ? 'password' : f.type === 'number' ? 'number' : 'text'}
          value={String(value ?? '')}
          placeholder={secretSaved ? 'Saved: leave empty to keep it' : f.placeholder}
          autoComplete="off"
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>}
    </div>
  )
}

/** Named secrets, a row each: a saved one's value is left empty to keep it. */
function SecretsInput({ secrets, savedNames, onChange }: { secrets: Secret[]; savedNames: string; onChange: (v: Secret[]) => void }) {
  const saved = new Set(savedNames.split(',').map((n) => n.trim()).filter(Boolean))
  const update = (at: number, s: Partial<Secret>) => onChange(secrets.map((was, k) => (k === at ? { ...was, ...s } : was)))
  return (
    <div className="grid gap-2">
      {secrets.map((s, k) => (
        <div key={k} className="flex items-center gap-2">
          <Input aria-label="Name" value={s.name} placeholder="API_KEY" autoComplete="off" spellCheck={false} className="w-2/5 font-mono text-xs" onChange={(e) => update(k, { name: e.target.value.replace(/[^A-Za-z0-9_]/g, '_') })} />
          <Input aria-label="Value" type="password" value={s.value} placeholder={saved.has(s.name) ? 'Saved: leave empty to keep it' : 'Value'} autoComplete="off" className="flex-1" onChange={(e) => update(k, { value: e.target.value })} />
          <Button type="button" size="icon-xs" variant="ghost" className="text-muted-foreground" aria-label={`Remove ${s.name || 'secret'}`} onClick={() => onChange(secrets.filter((_, j) => j !== k))}>
            <X />
          </Button>
        </div>
      ))}
      <Button type="button" size="xs" variant="ghost" className="justify-self-start text-muted-foreground" onClick={() => onChange([...secrets, { name: '', value: '' }])}>
        <Plus /> Add a secret
      </Button>
    </div>
  )
}
