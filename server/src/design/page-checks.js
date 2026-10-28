// Runs inside the rendered artboard (injected as written, never transpiled). Defines:
//   __folioWhere(selector) → where an element is in the stored file (a component instance counts as one element)
//   __folioChecks({ w, h, kind }) → { issues, contentHeight }
;(function () {
  function sourceOf(el) {
    // A flattened instance's root carries where the instance sits in the stored file.
    var flat = null
    for (var f = el.closest('[data-folio-host]'); f; f = f.parentElement && f.parentElement.closest('[data-folio-host]')) flat = f
    if (flat) return { selector: flat.getAttribute('data-folio-host'), component: flat.getAttribute('data-folio-instance') || undefined }
    var host = null
    for (var n = el.parentElement && el.parentElement.closest('x-component'); n; n = n.parentElement && n.parentElement.closest('x-component')) host = n
    var target = host || el
    var steps = []
    for (var m = target; m && m.tagName !== 'BODY' && m.parentElement; m = m.parentElement) {
      steps.unshift(m.tagName.toLowerCase() + ':nth-child(' + (Array.prototype.indexOf.call(m.parentElement.children, m) + 1) + ')')
    }
    return { selector: ['body'].concat(steps).join(' > '), component: host ? host.getAttribute('name') || undefined : undefined }
  }

  function label(el) {
    var text = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40)
    return '<' + el.tagName.toLowerCase() + '>' + (text ? ' “' + text + '”' : '')
  }

  window.__folioWhere = function (selector) {
    var el = document.querySelector(selector)
    if (!el) return null
    var at = sourceOf(el)
    return { selector: at.selector, component: at.component, label: label(el) }
  }

  window.__folioChecks = function (args) {
    var issues = []
    function add(level, check, el, message) {
      var item = { level: level, check: check, message: message }
      if (el) {
        var at = sourceOf(el)
        item.selector = at.selector
        if (at.component) item.component = at.component
      }
      issues.push(item)
    }
    var all = Array.prototype.filter.call(document.body.querySelectorAll('*'), function (el) {
      return !el.closest('[data-folio-inject]') && el.tagName !== 'X-COMPONENT'
    })
    function visible(el) {
      var r = el.getBoundingClientRect()
      var s = getComputedStyle(el)
      // 1px boxes are the visually-hidden pattern for screen-reader text: not visible on purpose.
      return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0
    }
    function clipsX(el) {
      return ['hidden', 'clip', 'auto', 'scroll'].indexOf(getComputedStyle(el).overflowX) >= 0
    }
    function ownText(el) {
      return Array.prototype.some.call(el.childNodes, function (n) { return n.nodeType === 3 && (n.textContent || '').trim() })
    }

    // 1. Out of the frame sideways: the outermost offender only; inside a clipping box is fine.
    var out = all.filter(function (el) {
      if (!visible(el) || getComputedStyle(el).position === 'fixed') return false
      var r = el.getBoundingClientRect()
      if (r.right <= args.w + 1 && r.left >= -1) return false
      for (var p = el.parentElement; p && p !== document.body; p = p.parentElement) if (clipsX(p)) return false
      return true
    })
    out.filter(function (el) { return out.indexOf(el.parentElement) < 0 }).slice(0, 6).forEach(function (el) {
      var r = el.getBoundingClientRect()
      add('error', 'overflow', el, label(el) + ' sticks out of the ' + args.w + 'px frame (' + Math.round(r.left) + '…' + Math.round(r.right) + ' px). At this width it needs to wrap, shrink or stack.')
    })

    // 2. Text cut off by a clipping box, or running past its box.
    all.forEach(function (el) {
      if (!visible(el) || !ownText(el)) return
      var s = getComputedStyle(el)
      var clipped = ['hidden', 'clip'].indexOf(s.overflowX) >= 0 || ['hidden', 'clip'].indexOf(s.overflowY) >= 0
      if (clipped && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) {
        add('warning', 'clipped-text', el, label(el) + ': text is cut off' + (s.textOverflow === 'ellipsis' ? ' (ellipsis)' : '') + ' — its box is ' + el.clientWidth + '×' + el.clientHeight + ', the text needs ' + el.scrollWidth + '×' + el.scrollHeight + '.')
      } else if (!clipped && s.display !== 'inline' && el.scrollWidth > el.clientWidth + 2) {
        add('warning', 'text-overflow', el, label(el) + ': text runs ' + (el.scrollWidth - el.clientWidth) + 'px past its box.')
      }
    })

    // 3. Images that did not load.
    Array.prototype.forEach.call(document.images, function (img) {
      if (img.complete && img.naturalWidth === 0) add('error', 'broken-image', img, 'Image did not load: ' + String(img.getAttribute('src')).slice(0, 120))
    })

    // 4. Fonts asked for but not loaded.
    var generic = ['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'ui-rounded', 'emoji', 'math', '-apple-system', 'blinkmacsystemfont']
    var loaded = {}
    document.fonts.forEach(function (f) { if (f.status === 'loaded') loaded[f.family.replace(/["']/g, '').toLowerCase()] = true })
    var missing = {}
    all.forEach(function (el) {
      if (!ownText(el) || !visible(el)) return
      var first = getComputedStyle(el).fontFamily.split(',')[0].trim().replace(/["']/g, '')
      var key = first.toLowerCase()
      if (generic.indexOf(key) < 0 && !loaded[key] && !missing[first]) missing[first] = el
    })
    Object.keys(missing).forEach(function (fam) {
      add('warning', 'font', missing[fam], 'Font "' + fam + '" did not load; this text shows in a fallback font. Use a Google Fonts family (find_fonts) or a font token.')
    })

    // 5. Small text and small tap targets.
    var small = 0
    all.forEach(function (el) {
      if (!ownText(el) || !visible(el)) return
      var size = parseFloat(getComputedStyle(el).fontSize)
      if (size < 12 && small++ < 4) add('warning', 'small-text', el, label(el) + ' is ' + size + 'px; keep text at 12px or more.')
    })
    var phone = args.w <= 480
    var min = phone ? 44 : 24
    var targets = 0
    var all_targets = Array.prototype.filter.call(document.body.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, summary'), function (el) {
      return visible(el) && getComputedStyle(el).display !== 'inline'
    })
    // A control inside a <label> is tapped through the whole label.
    var rects = all_targets.map(function (el) {
      var lab = /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) ? el.closest('label') : null
      return (lab || el).getBoundingClientRect()
    })
    // WCAG 2.5.8 spacing exception: an undersized target passes when a 24px circle on its centre
    // stays clear of every other target.
    function spaced(i) {
      var r = rects[i]
      var cx = r.left + r.width / 2
      var cy = r.top + r.height / 2
      for (var j = 0; j < rects.length; j++) {
        if (j === i) continue
        var o = rects[j]
        var dx = Math.max(o.left - cx, 0, cx - o.right)
        var dy = Math.max(o.top - cy, 0, cy - o.bottom)
        if (Math.sqrt(dx * dx + dy * dy) < 12) return false
      }
      return true
    }
    all_targets.forEach(function (el, i) {
      var r = rects[i]
      if (r.width >= min && r.height >= min) return
      if (!phone && spaced(i)) return
      if (targets++ < 6) {
        add('warning', 'target-size', el, label(el) + ' is ' + Math.round(r.width) + '×' + Math.round(r.height) + 'px; make tap targets at least ' + min + '×' + min + 'px' + (phone ? ' on phones (Apple HIG: 44pt).' : ' (WCAG 2.5.8), or space them further apart.'))
      }
    })

    // 6. Leftovers: unfilled template holes, Latin filler.
    var text = document.body.innerText
    var hole = text.match(/\{\{[^}]+\}\}/)
    if (hole) add('error', 'template', null, 'Unfilled {{…}} placeholder shows as text: ' + hole[0])
    if (/lorem ipsum/i.test(text)) add('warning', 'filler', null, 'Lorem ipsum filler text: write the real copy, or a clear placeholder like [CUSTOMER QUOTE].')

    // 7. vh units on a page: its canvas frame is as tall as the whole page, so 100vh means the full height.
    if (args.kind === 'page') {
      var css = Array.prototype.map.call(document.querySelectorAll('style:not([data-folio-inject])'), function (s) { return s.textContent }).join('\n') +
        Array.prototype.map.call(document.querySelectorAll('[style]'), function (e) { return e.getAttribute('style') }).join('\n')
      var vh = css.match(/[\d.]+[dsl]?vh\b/)
      if (vh) add('warning', 'vh-units', null, '"' + vh[0] + '" in a page: its frame is as tall as the whole page, so vh units stretch with it. Size sections in px or rem.')
    }

    // Content height: the bottom of the lowest visible thing.
    var bottom = 0
    all.forEach(function (el) {
      if (!visible(el) || getComputedStyle(el).position === 'fixed') return
      bottom = Math.max(bottom, el.getBoundingClientRect().bottom + window.scrollY)
    })
    return { issues: issues, contentHeight: Math.ceil(bottom) }
  }
})()
