import type { ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation, useParams, useSearchParams } from 'react-router'
import { useMe } from '@/lib/auth'
import { AuthPage } from '@/pages/AuthPage'
import { SpacesPage } from '@/pages/SpacesPage'
import { SpacePage } from '@/pages/SpacePage'
import { SettingsPage } from '@/pages/SettingsPage'
import { LandingPage } from '@/pages/LandingPage'
import { RenderPage } from '@/pages/RenderPage'
import { PublishedPage, SharedLinkPage } from '@/pages/PublicPage'

function RequireUser({ children }: { children: ReactNode }) {
  const me = useMe()
  const location = useLocation()
  if (me.isPending) return <div className="h-svh" />
  if (!me.data) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  return children
}

/**
 * A space's address. Signed out with an item's invite link, it opens the item's public page (in the
 * space's brand, view only, with Edit or Comment to sign in); otherwise it needs signing in.
 */
function SpaceRoute() {
  const me = useMe()
  const { itemId } = useParams()
  const [params] = useSearchParams()
  const invite = params.get('invite')
  if (me.isPending) return <div className="h-svh" />
  if (!me.data && invite && itemId) return <SharedLinkPage itemId={itemId} token={invite} />
  return (
    <RequireUser>
      <SpacePage />
    </RequireUser>
  )
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/signup" element={<AuthPage mode="signup" />} />
      <Route path="/" element={<LandingPage />} />
      <Route path="/home" element={<RequireUser><SpacesPage /></RequireUser>} />
      <Route path="/settings" element={<RequireUser><SettingsPage /></RequireUser>} />
      <Route path="/s/:spaceId/:itemId?" element={<SpaceRoute />} />
      <Route path="/p/:slug" element={<PublishedPage />} />
      <Route path="/render/:spaceId/:itemId" element={<RequireUser><RenderPage /></RequireUser>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
