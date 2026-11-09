// The docs' few moving parts, in plain JavaScript (served as /docs/docs.js): search on ⌘K, copy
// buttons, tabbed code blocks, Copy page, the theme, "On this page" following the reading, and the
// page list as a drawer on small screens. Everything on the page works and reads without it.
(() => {
  const $ = (sel, root = document) => root.querySelector(sel)
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)]
  const root = document.documentElement

  // ---- theme: the visitor's pick, or their system's ----
  const media = matchMedia('(prefers-color-scheme: dark)')
  const read = () => { try { return localStorage.getItem('artifacts-docs-theme') || 'system' } catch { return 'system' } }
  function applyTheme(pick) {
    try { pick === 'system' ? localStorage.removeItem('artifacts-docs-theme') : localStorage.setItem('artifacts-docs-theme', pick) } catch {}
    root.dataset.themePick = pick
    root.dataset.theme = pick === 'dark' || (pick === 'system' && media.matches) ? 'dark' : 'light'
    for (const b of $$('[data-pick]')) b.setAttribute('aria-checked', String(b.dataset.pick === pick))
  }
  applyTheme(read())
  media.addEventListener('change', () => read() === 'system' && applyTheme('system'))
  for (const b of $$('[data-pick]')) b.addEventListener('click', () => applyTheme(b.dataset.pick))
  $('[data-theme-toggle]')?.addEventListener('click', () => applyTheme(root.dataset.theme === 'dark' ? 'light' : 'dark'))

  // ---- copying ----
  async function copy(text, button) {
    try {
      await navigator.clipboard.writeText(text)
      button.classList.add('copied')
      setTimeout(() => button.classList.remove('copied'), 1600)
      return true
    } catch {
      return false
    }
  }
  for (const b of $$('[data-copy]')) {
    b.addEventListener('click', () => {
      const block = b.closest('.code-block')
      const pre = $('.code-body:not([hidden]) pre', block)
      if (pre) copy(pre.innerText.replace(/\n$/, ''), b)
    })
  }

  // ---- tabbed code blocks ----
  for (const group of $$('[data-tabs]')) {
    const tabs = $$('[role="tab"]', group)
    for (const t of tabs) {
      t.addEventListener('click', () => {
        for (const x of tabs) x.setAttribute('aria-selected', String(x === t))
        for (const p of $$('[data-panel]', group)) p.hidden = p.dataset.panel !== t.dataset.tab
      })
    }
  }

  // ---- Copy page ----
  const pageBox = $('.copy-page')
  if (pageBox) {
    const menu = $('.copy-menu', pageBox)
    const more = $('[data-copy-menu]', pageBox)
    const label = $('.copy-main span', pageBox)
    const close = () => { menu.hidden = true; more.setAttribute('aria-expanded', 'false') }
    more.addEventListener('click', (e) => {
      e.stopPropagation()
      menu.hidden = !menu.hidden
      more.setAttribute('aria-expanded', String(!menu.hidden))
    })
    document.addEventListener('click', (e) => { if (!pageBox.contains(e.target)) close() })
    for (const b of $$('[data-copy-page]', pageBox)) {
      b.addEventListener('click', async () => {
        close()
        const md = await fetch(pageBox.dataset.md).then((r) => (r.ok ? r.text() : null)).catch(() => null)
        if (md && (await copy(md, b))) {
          label.textContent = 'Copied'
          setTimeout(() => { label.textContent = 'Copy page' }, 1600)
        }
      })
    }
  }

  // ---- "On this page" follows the reading ----
  const tocLinks = $$('.toc a')
  if (tocLinks.length) {
    const targets = tocLinks.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1)))).filter(Boolean)
    let ticking = false
    const update = () => {
      ticking = false
      const top = 120
      let current = targets[0]
      for (const t of targets) if (t.getBoundingClientRect().top <= top) current = t
      // At the bottom of the page the last heading is the one being read.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = targets.at(-1)
      for (const a of tocLinks) a.classList.toggle('active', a.hash === `#${current?.id}`)
    }
    addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update) } }, { passive: true })
    update()
  }

  // ---- the page list as a drawer ----
  const openNav = (open) => document.body.classList.toggle('nav-open', open)
  $('[data-menu]')?.addEventListener('click', () => openNav(!document.body.classList.contains('nav-open')))
  $('[data-scrim]')?.addEventListener('click', () => openNav(false))
  $('.sidebar a.active')?.scrollIntoView({ block: 'center' })

  // ---- search ----
  const dialog = $('[data-search-dialog]')
  const input = $('input', dialog)
  const list = $('.search-results', dialog)
  let index = null
  let results = []
  let sel = 0
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  const mark = (text, words) => {
    let out = esc(text)
    for (const w of words) out = out.replace(new RegExp(`(${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'), '<mark>$1</mark>')
    return out
  }
  const snippet = (text, words) => {
    const lower = text.toLowerCase()
    const first = Math.min(...words.map((w) => { const i = lower.indexOf(w); return i < 0 ? Infinity : i }))
    // Start a few words before the first match, at the start of a word.
    let cut = Number.isFinite(first) ? Math.max(0, first - 40) : 0
    if (cut > 0) { const space = text.indexOf(' ', cut); cut = space >= 0 && space < first ? space + 1 : cut }
    return (cut > 0 ? '…' : '') + text.slice(cut, cut + 180) + (text.length > cut + 180 ? '…' : '')
  }
  function search(q) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length || !index) return []
    const scored = []
    for (const e of index) {
      const head = e.h.toLowerCase()
      const page = e.p.toLowerCase()
      const body = e.x.toLowerCase()
      let score = 0
      let ok = true
      for (const w of words) {
        const s = (head.includes(w) ? 8 : 0) + (page.includes(w) ? 4 : 0) + (body.includes(w) ? 1 : 0)
        if (!s) { ok = false; break }
        score += s
      }
      if (!ok) continue
      if (head === q.toLowerCase() || page === q.toLowerCase()) score += 20
      if (!e.h) score += 1
      scored.push({ e, score })
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, 24).map((r) => r.e)
  }
  function draw() {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean)
    if (!input.value.trim()) { list.innerHTML = ''; return }
    if (!results.length) { list.innerHTML = `<li class="r-none">No results for “${esc(input.value.trim())}”</li>`; return }
    list.innerHTML = results.map((r, i) => `<li role="option" aria-selected="${i === sel}"${i === sel ? ' class="sel"' : ''}><a href="${r.u}"><span class="r-where">${esc(r.g)}${r.h ? ` › ${esc(r.p)}` : ''}</span><span class="r-head">${mark(r.h || r.p, words)}</span>${r.x ? `<span class="r-text">${mark(snippet(r.x, words), words)}</span>` : ''}</a></li>`).join('')
    $('.sel', list)?.scrollIntoView({ block: 'nearest' })
  }
  async function openSearch() {
    dialog.hidden = false
    document.body.style.overflow = 'hidden'
    input.focus()
    input.select()
    if (!index) {
      index = await fetch('/docs/search.json').then((r) => r.json()).catch(() => [])
      results = search(input.value)
      draw()
    }
  }
  function closeSearch() {
    dialog.hidden = true
    document.body.style.overflow = ''
  }
  for (const b of $$('[data-search]')) b.addEventListener('click', openSearch)
  dialog.addEventListener('click', (e) => { if (e.target === dialog || e.target.closest('.search-results a')) closeSearch() })
  input.addEventListener('input', () => { sel = 0; results = search(input.value); draw() })
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!results.length) return
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length
      draw()
    } else if (e.key === 'Enter' && results[sel]) {
      e.preventDefault()
      closeSearch()
      location.href = results[sel].u
    }
  })
  addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '') || document.activeElement?.isContentEditable
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); dialog.hidden ? openSearch() : closeSearch() }
    else if (e.key === '/' && !typing && dialog.hidden) { e.preventDefault(); openSearch() }
    else if (e.key === 'Escape') { if (!dialog.hidden) closeSearch(); openNav(false) }
  })
})()
