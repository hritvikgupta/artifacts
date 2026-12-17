import { lazy, type ReactNode, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation, useParams, useSearchParams } from 'react-router'
import { useAnalyticsPerson } from '@/lib/analytics'
import { useMe } from '@/lib/auth'
import { LandingPage } from '@/pages/LandingPage'
import { display, GITHUB_QUICKSTART_URL, GITHUB_URL, GitHubIcon, SiteFooter, SiteHeader } from '@/components/landing/SiteChrome'
import { buttonVariants } from '@/components/ui/button'
import { STATIC_SITE } from '@/lib/static-site'
import { cn } from '@/lib/utils'

// The landing page comes in the first download; the app's pages (and their editors) load when opened.
const PricingPage = lazy(() => import('@/pages/PricingPage').then((m) => ({ default: m.PricingPage })))
const ExamplesPage = lazy(() => import('@/pages/ExamplesPage').then((m) => ({ default: m.ExamplesPage })))
const TemplatesPage = lazy(() => import('@/pages/TemplatesPage').then((m) => ({ default: m.TemplatesPage })))
const TemplatePage = lazy(() => import('@/pages/TemplatesPage').then((m) => ({ default: m.TemplatePage })))
const RolesPage = lazy(() => import('@/pages/RolesPage').then((m) => ({ default: m.RolesPage })))
const RolePage = lazy(() => import('@/pages/RolePage').then((m) => ({ default: m.RolePage })))
const IndustryPage = lazy(() => import('@/pages/IndustryPage').then((m) => ({ default: m.IndustryPage })))
const AuthPage = lazy(() => import('@/pages/AuthPage').then((m) => ({ default: m.AuthPage })))
const SpacesPage = lazy(() => import('@/pages/SpacesPage').then((m) => ({ default: m.SpacesPage })))
const SpacePage = lazy(() => import('@/pages/SpacePage').then((m) => ({ default: m.SpacePage })))
const SettingsPage = lazy(() => import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const ToolkitPage = lazy(() => import('@/pages/ToolkitPage').then((m) => ({ default: m.ToolkitPage })))
const DataPage = lazy(() => import('@/pages/DataPage').then((m) => ({ default: m.DataPage })))
const RenderPage = lazy(() => import('@/pages/RenderPage').then((m) => ({ default: m.RenderPage })))
const PublishedPage = lazy(() => import('@/pages/PublicPage').then((m) => ({ default: m.PublishedPage })))
const SharedLinkPage = lazy(() => import('@/pages/PublicPage').then((m) => ({ default: m.SharedLinkPage })))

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

function StaticSiteNotice() {
  return (
    <div className="min-h-svh bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto flex max-w-2xl flex-col items-center px-4 py-24 text-center sm:py-32">
        <h1 className={cn('text-3xl font-medium tracking-tight text-balance sm:text-4xl', display)}>
          This is the static Artifacts site
        </h1>
        <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-pretty text-muted-foreground">
          Sign-in, the live workspace and its API run when you self-host Artifacts. The full open-source app is free under the MIT license.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <a href={GITHUB_QUICKSTART_URL} target="_blank" rel="noreferrer" className={cn(buttonVariants({ size: 'lg', className: 'rounded-full px-5' }))}>
            Quick Start on GitHub
          </a>
          <a href={GITHUB_URL} target="_blank" rel="noreferrer" className={cn(buttonVariants({ size: 'lg', variant: 'outline', className: 'rounded-full px-5' }))}>
            <GitHubIcon className="size-4" />Star on GitHub
          </a>
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}

export function App() {
  useAnalyticsPerson(useMe().data)
  return (
    <Suspense fallback={<div className="h-svh" />}>
      <Routes>
        <Route path="/login" element={STATIC_SITE ? <StaticSiteNotice /> : <AuthPage mode="login" />} />
        <Route path="/signup" element={STATIC_SITE ? <StaticSiteNotice /> : <AuthPage mode="signup" />} />
        <Route path="/" element={<LandingPage />} />
        <Route path="/pricing" element={<PricingPage />} />
        <Route path="/examples" element={<ExamplesPage />} />
        <Route path="/templates" element={<TemplatesPage />} />
        <Route path="/templates/:slug" element={<TemplatePage />} />
        <Route path="/roles" element={<RolesPage />} />
        <Route path="/roles/:slug" element={<RolePage />} />
        <Route path="/industries/:slug" element={<IndustryPage />} />
        <Route path="/home" element={STATIC_SITE ? <StaticSiteNotice /> : <RequireUser><SpacesPage /></RequireUser>} />
        <Route path="/settings" element={STATIC_SITE ? <StaticSiteNotice /> : <RequireUser><SettingsPage /></RequireUser>} />
        <Route path="/toolkit" element={STATIC_SITE ? <StaticSiteNotice /> : <RequireUser><ToolkitPage /></RequireUser>} />
        <Route path="/data" element={STATIC_SITE ? <StaticSiteNotice /> : <RequireUser><DataPage /></RequireUser>} />
        <Route path="/s/:spaceId/:itemId?" element={STATIC_SITE ? <StaticSiteNotice /> : <SpaceRoute />} />
        <Route path="/p/:slug" element={STATIC_SITE ? <StaticSiteNotice /> : <PublishedPage />} />
        <Route path="/render/:spaceId/:itemId" element={STATIC_SITE ? <StaticSiteNotice /> : <RequireUser><RenderPage /></RequireUser>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
