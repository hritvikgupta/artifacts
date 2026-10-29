/**
 * The Google tag (Google Tag Manager container GTM-NXNXJDFD), exactly as Google gives it, to go right
 * after <head> on every page. Only production builds carry it (the app's index.html through Vite,
 * the blog through blog.mjs), so local and test visits are not counted.
 */
export const GOOGLE_TAG = `<script async src="https://www.googletagmanager.com/gtm.js?id=GTM-NXNXJDFD"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
</script>`

export function withGoogleTag(html) {
  if (html.split('<head>').length !== 2) throw new Error('the page needs exactly one <head> for the Google tag')
  return html.replace('<head>', () => `<head>\n${GOOGLE_TAG}`)
}
