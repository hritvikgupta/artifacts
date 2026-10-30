import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { FcGoogle } from 'react-icons/fc'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, type User } from '@/lib/api'
import { FolioMark } from '@/components/FolioMark'

export function AuthPage({ mode }: { mode: 'login' | 'signup' }) {
  const [params] = useSearchParams()
  const next = params.get('next') || '/home'
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  // Back from Google with an error, it shows here.
  const [error, setError] = useState(params.get('error') ?? '')
  const providers = useQuery({ queryKey: ['auth-providers'], queryFn: () => api.get<{ google: boolean }>('/auth/providers'), staleTime: Infinity })
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setBusy(true)
    setError('')
    try {
      const user = await api.post<User>(`/auth/${mode}`, Object.fromEntries(form))
      queryClient.setQueryData(['me'], user)
      navigate(next, { replace: true })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const other = mode === 'login' ? 'signup' : 'login'
  return (
    <div className="grid min-h-svh place-items-center bg-background px-4">
      <div className="w-full max-w-[22rem]">
        <div className="mb-8 flex flex-col items-center text-center">
          <FolioMark className="size-11 shadow-sm" />
          <h1 className="mt-5 text-xl font-semibold tracking-tight">{mode === 'login' ? 'Sign in to Artifacts' : 'Create your Artifacts account'}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {next.startsWith('/s/') ? 'Sign in to open what was shared with you.' : 'Where your agents publish work and your team works on it.'}
          </p>
        </div>
        {providers.data?.google && (
          <>
            {/* A plain link: the server sends the browser on to Google and back. */}
            <a href={`/api/auth/google?next=${encodeURIComponent(next)}`} className="flex h-9 w-full items-center justify-center gap-2 rounded-md border bg-background text-sm font-medium shadow-xs transition-colors hover:bg-muted">
              <FcGoogle className="size-4" /> Continue with Google
            </a>
            <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" /> or with email <span className="h-px flex-1 bg-border" />
            </div>
          </>
        )}
        <form onSubmit={submit} className="space-y-4">
          {mode === 'signup' && (
            <div className="space-y-1.5">
              <Label htmlFor="name">Name</Label>
              <Input id="name" name="name" autoComplete="name" className="h-9" required />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" name="email" type="email" autoComplete="email" placeholder="you@company.com" className="h-9" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              minLength={mode === 'signup' ? 8 : undefined}
              className="h-9"
              required
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="h-9 w-full" disabled={busy}>
            {mode === 'login' ? 'Continue' : 'Create account'}
          </Button>
        </form>
        <p className="mt-6 text-center text-[13px] text-muted-foreground">
          {mode === 'login' ? 'New to Artifacts? ' : 'Already have an account? '}
          <Link className="font-medium text-foreground underline-offset-4 hover:underline" to={`/${other}?next=${encodeURIComponent(next)}`}>
            {mode === 'login' ? 'Create an account' : 'Sign in'}
          </Link>
        </p>
      </div>
    </div>
  )
}
