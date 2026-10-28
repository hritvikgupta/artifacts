import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

const chapters = [
  { name: 'Sheets', extension: 'XLS', file: 'Launch budget', title: 'Make the numbers\nwork for your team.', description: 'Give your agent a place to build the model. Give your team the formulas, charts, and cells to work through it together.', details: ['Real formulas and editable cells', 'Comments on a cell, range, or chart', 'Export to Excel or CSV'], color: 'sheet' },
  { name: 'Documents', extension: 'DOC', file: 'Launch strategy', title: 'The first draft is\njust the beginning.', description: 'From the first idea to the final word. Your agent writes the draft, your team shapes the thinking, and every edit lives in the same document.', details: ['Live collaborative editing', 'Feedback attached to the exact passage', 'Your agent can read and refine the work'], color: 'document' },
  { name: 'PDFs', extension: 'PDF', file: 'Customer research', title: 'Keep the context.\nFind the conversation.', description: 'Bring the source material into the room. Read a report, highlight the detail that matters, and keep the conversation right beside it.', details: ['Read PDFs inside your space', 'Comments anchored to a page or passage', 'Research and deliverables, together'], color: 'pdf' },
  { name: 'Web designs', extension: 'WEB', file: 'Studio website', title: 'From an idea\nto an interface.', description: 'Let your agent turn a brief into a website design. Review the page, explore different sizes, and leave feedback on the element you mean.', details: ['HTML designs on a shared canvas', 'Responsive previews and design tokens', 'Comments on individual elements'], color: 'web' },
  { name: 'Canvases', extension: 'ART', file: 'Brand directions', title: 'A little room\nto think visually.', description: 'Put your agent’s design work on the table. Explore artboards, adjust the details, and build a shared visual direction with your team.', details: ['Artboards and reusable components', 'Editable typography, colors, and layout', 'A shared place to review the direction'], color: 'canvas' },
  { name: 'Slides', extension: 'SLD', file: 'The launch story', title: 'Good thinking.\nReady for the room.', description: 'Turn the work into a story worth presenting. Your agent builds the deck, your team sharpens the narrative, and the feedback stays on the slide.', details: ['Editable slide decks', 'Slide-specific feedback', 'One story for the whole team'], color: 'slides' },
]

function MiniArrow() {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M5 12h14m-5-5 5 5-5 5" /></svg>
}

function PageToolbar({ index }: { index: number }) {
  const chapter = chapters[index]
  return <div className="paper-toolbar"><span className={`paper-type paper-type-${chapter.color}`}>{chapter.extension}</span><b>{chapter.file}</b><span className="paper-toolbar-status"><i /> Saved</span><span className="paper-toolbar-dots">···</span></div>
}

function SheetPage() {
  const rows = [
    ['Community', '$8,400', '$7,250', '+$1,150'], ['Content', '$3,200', '$2,850', '+$350'], ['Partners', '$5,600', '$5,600', '—'], ['Design', '$4,800', '$4,120', '+$680'], ['Total', '$22,000', '$19,820', '+$2,180'],
  ]
  return <div className="paper-sheet"><div className="sheet-menu"><b>File</b><span>Edit</span><span>View</span><span>Insert</span><span>Format</span><span className="ml-auto">100%⌄</span></div><div className="sheet-formula"><span>D8</span><i>ƒx</i><b>=SUM(D3:D6)</b></div><div className="sheet-table-wrap"><div className="sheet-column-letters"><span /><span>A</span><span>B</span><span>C</span><span>D</span></div><div className="sheet-title-row"><span>1</span><strong>Launch budget — Q4</strong></div><table><caption className="sr-only">Illustrative launch budget</caption><thead><tr><th>2</th><th>Channel</th><th>Planned</th><th>Actual</th><th>Remaining</th></tr></thead><tbody>{rows.map((row, i) => <tr key={i} className={i === 4 ? 'sheet-total' : ''}><th>{i + 3}</th>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody></table></div><div className="sheet-bottom"><div className="sheet-chart"><span style={{ height: '68%' }} /><span style={{ height: '42%' }} /><span style={{ height: '87%' }} /><span style={{ height: '56%' }} /><i /><i /><i /></div><div><small>BUDGET REMAINING</small><strong>$2,180<span>.00</span></strong><p>Room for what comes next.</p></div></div><div className="sheet-tabs"><b>Launch budget</b><span>Forecast</span><span>+</span><small>All changes saved</small></div></div>
}

function DocumentPage() {
  return <div className="paper-document"><div className="document-format"><b>Normal text⌄</b><span>Geist⌄</span><span>12⌄</span><b>B</b><i>I</i><u>U</u><span>≡</span></div><div className="document-body"><span className="paper-kicker">STRATEGY / WORKING DRAFT</span><h4>A launch worth<br />talking about.</h4><p className="document-lead">A shared direction for the team.</p><div className="document-rule" /><h5>01 &nbsp; Start with the customer.</h5><p>Start with the people we’re building for.</p><p><mark>Make their story the starting point.</mark> Bring the team into the next draft.</p><div className="document-comment-pin">M<span>Can we lead with this?</span></div><div className="document-text-lines"><i /><i /></div><span className="document-page-number">01 / 03</span></div></div>
}

function PdfPage() {
  return <div className="paper-pdf"><div className="pdf-rail"><span>1</span><i /><span>2</span><i /><span>3</span><i /></div><div className="pdf-page"><div className="pdf-publication">FIELDWORK <span>RESEARCH SERIES / 024</span></div><h4>The way<br />we work,<br /><em>together.</em></h4><div className="pdf-rule" /><p>Conversations on the changing relationship between people, their tools, and the work they share.</p><div className="pdf-columns"><div><h5>THE HUMAN PART</h5><p>Good work grows through a shared understanding. The tools we use should make that understanding easier to build.</p></div><div><h5>THE NEXT CHAPTER</h5><p><mark>Less distance between an idea and something your team can use.</mark> A place for the work to keep moving.</p></div></div><span className="pdf-page-number">FIELD NOTES &nbsp; / &nbsp; 01</span></div></div>
}

function WebPage() {
  return <div className="paper-web"><div className="web-browser"><span /><span /><span /><div>studio.forma /</div><span>↗</span></div><div className="web-preview"><div className="web-nav"><b>forma®</b><span>Objects &nbsp; Studio &nbsp; Journal</span><span>Bag (0)</span></div><div className="web-hero"><div><span className="web-overline">OBJECTS WITH INTENTION</span><h4>Less, but<br /><em>considered.</em></h4><p>Everyday objects.<br />An uncommon point of view.</p><span className="web-shop">Explore the collection <span>↗</span></span></div><div className="web-sculpture"><i /><i /><span>FORM No. 04</span></div></div><div className="web-footer"><span>Made slowly. Made to stay.</span><span>THE STUDIO COLLECTION — 2026</span></div></div></div>
}

function CanvasPage() {
  return <div className="paper-canvas"><div className="canvas-tools"><span>↖</span><span>□</span><b>T</b><span>○</span><span>╱</span><span>+</span></div><div className="canvas-artboards"><div className="canvas-artboard-label">Brand direction / 01 <span>1080 × 1350</span></div><div className="canvas-poster"><div className="canvas-poster-top"><span>FIELD<br />NOTES</span><span>EST.<br />2026</span></div><div className="canvas-poster-art"><i /><i /><i /></div><h4>Make room<br /><em>for possibility.</em></h4><div className="canvas-selection"><i /><i /><i /><i /></div><span className="canvas-poster-bottom">A NEW WAY TO WORK, TOGETHER. ↗</span></div><div className="canvas-swatches"><i /><i /><i /><span>THE WORKING PALETTE</span></div></div><div className="canvas-properties"><span>DESIGN</span><div><small>Typography</small><b>Geist</b></div><div><small>Size</small><b>72 px</b></div><div><small>Fill</small><b><i /> #D9E1CB</b></div><div><small>Layout</small><b>Auto ↗</b></div></div></div>
}

function SlidesPage() {
  return <div className="paper-slides"><div className="slides-thumbnails"><div className="selected">01<i /></div><div>02<i /></div><div>03<i /></div><span>+</span></div><div className="slides-main"><div className="slide-presentation"><div className="slide-overline">THE NEXT CHAPTER <span>01 / 08</span></div><h4>Big ideas.<br /><em>Shared<br />beginnings.</em></h4><div className="slide-graphic"><i /><i /><i /></div><div className="slide-bottom"><span>PRODUCT LAUNCH</span><span>FOLIO / 2026</span></div></div><div className="slides-notes"><span>Speaker notes</span><p>Start with the people we’re building this for.</p></div></div></div>
}

const pageContents = [SheetPage, DocumentPage, PdfPage, WebPage, CanvasPage, SlidesPage]

function ArtifactPage({ index }: { index: number }) {
  const Content = pageContents[index]
  return <div className={`paper-page paper-page-${chapters[index].color}`}><PageToolbar index={index} /><Content /></div>
}

export function ArtifactShowcase({ start, signedIn }: { start: string; signedIn: boolean }) {
  const root = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const trigger = useRef<ScrollTrigger | null>(null)
  const timeline = useRef<gsap.core.Timeline | null>(null)
  const [active, setActive] = useState(-1)

  useLayoutEffect(() => {
    const media = gsap.matchMedia()
    media.add('(min-width: 900px) and (min-height: 760px) and (prefers-reduced-motion: no-preference)', () => {
      const element = stage.current!
      const cards = gsap.utils.toArray<HTMLElement>('.stack-card', element)
      const copies = gsap.utils.toArray<HTMLElement>('.stack-feature', element)
      const intro = element.querySelector('.stack-intro')
      const heroNote = element.querySelector('.stack-hero-note')
      cards.forEach((card, i) => gsap.set(card, { x: i * 13, y: -i * 22, rotationX: 0, rotationY: 0, rotationZ: 0, scale: 1 - i * .022, zIndex: 20 - i, transformPerspective: 0 }))
      gsap.set(intro, { x: 0, y: 0, yPercent: -55, autoAlpha: 1 })
      gsap.set(copies, { autoAlpha: 0, y: 22 })
      let currentIndex = -1
      const sequence = gsap.timeline({
        defaults: { ease: 'power3.inOut' },
        scrollTrigger: { trigger: root.current, start: 'top 80px', end: () => `+=${window.innerHeight * 6.2}`, pin: element, scrub: .65, invalidateOnRefresh: true, anticipatePin: 1 },
        onUpdate() {
          const index = this.time() < .6 ? -1 : Math.min(chapters.length - 1, Math.floor((this.time() - .6) / 1.35))
          if (index !== currentIndex) {
            currentIndex = index
            setActive(index)
          }
        },
      })
      sequence.to({}, { duration: .35 })
      sequence.to(intro, { autoAlpha: 0, x: -35, duration: .4 }, .2)
      sequence.to(heroNote, { autoAlpha: 0, duration: .25 }, .2)
      chapters.forEach((_, i) => {
        const at = .6 + i * 1.35
        sequence.addLabel(`artifact-${i}`, at)
        if (i > 0) {
          sequence.to(copies[i - 1], { autoAlpha: 0, y: -18, duration: .25 }, at)
          sequence.to(cards[i - 1], { x: () => -element.clientWidth * .55, y: -110, rotationZ: 0, scale: .92, opacity: 0, duration: .65 }, at)
        }
        sequence.set(cards[i], { zIndex: 40 + i }, at)
        sequence.to(cards[i], { x: () => -element.clientWidth * .515, y: 0, rotationX: 0, rotationY: 0, rotationZ: 0, scale: 1, opacity: 1, duration: .85 }, at)
        sequence.fromTo(copies[i], { autoAlpha: 0, y: 22 }, { autoAlpha: 1, y: 0, duration: .55 }, at + .3)
        cards.slice(i + 1).forEach((card, j) => {
          sequence.to(card, { x: () => element.clientWidth * .115 + j * 7, y: () => element.clientHeight * .34 - j * 8, rotationX: 0, rotationY: 0, rotationZ: 0, scale: .25 - j * .009, opacity: .85, duration: .85 }, at)
        })
        sequence.to({}, { duration: .5 }, at + .85)
      })
      timeline.current = sequence
      trigger.current = sequence.scrollTrigger ?? null
      let mounted = true
      void document.fonts.ready.then(() => { if (mounted) ScrollTrigger.refresh() })
      return () => {
        mounted = false
        trigger.current = null
        timeline.current = null
        const animatedNodes = [intro, heroNote, ...cards, ...copies]
        animatedNodes.forEach(node => node?.removeAttribute('style'))
        setActive(-1)
      }
    }, root)
    return () => media.revert()
  }, [])

  function jumpToChapter(index: number) {
    const scrollTrigger = trigger.current
    const sequence = timeline.current
    if (scrollTrigger && sequence) {
      const time = sequence.labels[`artifact-${index}`] + .95
      window.scrollTo({ top: scrollTrigger.start + time / sequence.duration() * (scrollTrigger.end - scrollTrigger.start), behavior: 'smooth' })
    } else {
      document.getElementById(`artifact-static-${index}`)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' })
    }
  }

  return <>
    <section ref={root} id="artifacts" className="artifact-story" aria-label="Explore the Artifacts office">
      <div ref={stage} className="stack-stage" data-active-artifact={active < 0 ? 'intro' : chapters[active].name}>
        <div className="stack-stage-grid" aria-hidden="true" />
        <div className="stack-intro">
          <p className="landing-kicker"><i /> A workspace for people and agents</p>
          <h1>Office for<br /><span>AI Agents.</span></h1>
          <p className="stack-intro-body">Give your agents a place to do their best work.<br className="hidden xl:block" /> And your team a place to make it their own.</p>
          <div className="stack-intro-actions"><Link to={start} className="landing-cta">{signedIn ? 'Open your office' : 'Step inside'}<MiniArrow /></Link><a href="#collaboration" className="landing-secondary-link">Meet your new workspace <span>↗</span></a></div>
          <div className="stack-intro-proof"><span>Built for agents.</span><i /><span>Made for teamwork.</span></div>
        </div>
        <div className="artifact-deck" aria-hidden="true">
          {chapters.map((chapter, i) => <div className={`stack-card stack-card-${i}`} key={chapter.name} data-artifact={chapter.name}><ArtifactPage index={i} /></div>)}
        </div>
        <div className="stack-feature-descriptions">
          {chapters.map((chapter, i) => <article className="stack-feature" key={chapter.name} aria-hidden={active !== i}>
            <p className="landing-kicker"><span className="chapter-number">0{i + 1} / 06</span>{chapter.name}</p>
            <h2>{chapter.title.split('\n').map((line, n) => <span key={n}>{line}</span>)}</h2>
            <p>{chapter.description}</p>
            <ul>{chapter.details.map(detail => <li key={detail}><span>↗</span>{detail}</li>)}</ul>
            <Link to={start} className="landing-secondary-link">Make room for your work <MiniArrow /></Link>
          </article>)}
        </div>
        <div className="stack-hero-note"><span className="scroll-note-icon">↓</span><span>Scroll to explore<br /><b>Your agent’s toolkit</b></span></div>
        <div className="stack-chapter-nav" aria-label="Artifact chapters">
          <span className="stack-chapter-label">The toolkit</span>
          {chapters.map((chapter, i) => <button key={chapter.name} onClick={() => jumpToChapter(i)} aria-current={active === i ? 'step' : undefined}><span>0{i + 1}</span>{chapter.name}<i /></button>)}
          <a href="#collaboration" className="stack-skip">Skip showcase <span>↓</span></a>
        </div>
      </div>
    </section>
    <section className="artifact-static-list" aria-label="The Artifacts toolkit">
      {chapters.map((chapter, i) => <article id={`artifact-static-${i}`} key={chapter.name} className="artifact-static-item"><div className="static-artifact-preview" aria-label={`Illustrative ${chapter.name.toLowerCase()} preview`}><ArtifactPage index={i} /></div><div><p className="landing-kicker">0{i + 1} / {chapter.name}</p><h2>{chapter.title.replace('\n', ' ')}</h2><p>{chapter.description}</p><ul>{chapter.details.map(detail => <li key={detail}>{detail}</li>)}</ul></div></article>)}
    </section>
  </>
}
