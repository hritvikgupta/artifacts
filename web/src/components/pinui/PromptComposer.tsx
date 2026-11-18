import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion, type Transition } from "motion/react";
import { ItemIcon } from "@/components/space/ItemIcon";
import type { ItemType } from "@/lib/api";
import "./prompt-composer.css";

/**
 * Prompt Composer, from Pin UI (https://www.pinui.xyz/components/prompt-composer): an assistant's field with its quick
 * actions fanned out behind it.
 *
 * Five cards stand up behind the field, each leaning its own way. Hover one and it lifts and straightens while its
 * neighbours lean out of the way, and its little drawing comes to life. Pick it and the fan sinks back behind the field
 * while the action arrives inside it as a chip, and the placeholder changes to suit. Send, and the composer starts
 * over: the field clears and the cards come up out of it again.
 *
 * In Artifacts the five cards are the kinds of item artifact makes (a workflow, a sheet, a dashboard, a deck, a report):
 * one clean card for all five, each with the kind's own icon and color (as the sidebar shows it) over a small preview of
 * the item. The pill beside the field picks the space the request goes to (a new one, or one of the person's). Pin UI's
 * voice mode is left out.
 *
 * One spring drives every morph, as in Bencho's SelectionList, so all the pieces land together.
 */

export type KindId = "workflow" | "sheet" | "dashboard" | "deck" | "report";

/** A space the pill can pick. */
export type ComposerSpace = { id: string; title: string; note?: string; /** Its mark (its icon or initial, in its colour), shown on the pill when picked. */ mark?: ReactNode };

export type PromptComposerProps = {
  theme?: "light" | "dark";
  /** The spaces the pill lists, after "New space". */
  spaces: ComposerSpace[];
  /** The space picked, or null for a new one. */
  space: string | null;
  onSpace: (id: string | null) => void;
  /** Fired when a prompt is sent, with the text and the kind of item picked (if any). */
  onSend?: (prompt: { text: string; kind: Kind | null }) => void;
  /** Sending: the field waits. */
  busy?: boolean;
};

export type Kind = {
  id: KindId;
  label: string;
  placeholder: string;
  /* the item it makes, for its icon */
  type: ItemType;
  /* its color, as the sidebar's icon for that kind */
  color: string;
  /* the card's lean at rest, in degrees */
  tilt: number;
  /* how high it stands, in px: the middle card a touch prouder */
  rise: number;
  /* which card lies over which, where they overlap */
  layer: number;
};

const KINDS: Kind[] = [
  { id: "workflow", label: "Workflow", placeholder: "What should the workflow do, and when?", type: "workflow", color: "#047857", tilt: -5, rise: 0, layer: 1 },
  { id: "sheet", label: "Sheet", placeholder: "What should the sheet hold?", type: "sheet", color: "#059669", tilt: 2.5, rise: 3, layer: 2 },
  { id: "dashboard", label: "Dashboard", placeholder: "What should the dashboard track?", type: "dashboard", color: "#0d9488", tilt: -2, rise: 6, layer: 4 },
  { id: "deck", label: "Deck", placeholder: "What is the deck about, and who is it for?", type: "slides", color: "#ea580c", tilt: 3, rise: 3, layer: 3 },
  { id: "report", label: "Report", placeholder: "What should the report cover?", type: "report", color: "#1d4ed8", tilt: -4.5, rise: 0, layer: 4 },
];

/* the same motion vocabulary as Bencho's SelectionList: one spring for every morph */
const morph: Transition = { type: "spring", visualDuration: 0.42, bounce: 0.16 };
const fade = (delay = 0): Transition => ({ duration: 0.22, ease: [0.25, 0.1, 0.25, 1], delay });
const blurIn = { opacity: 0, filter: "blur(6px)" };
const blurOut = { opacity: 1, filter: "blur(0px)" };

/* where each card stands along the field, as a share of its width */
const CENTRES = [14.2, 32.1, 50, 67.9, 85.8];

export default function PromptComposer({ theme = "light", spaces, space, onSpace, onSend, busy = false }: PromptComposerProps) {
  const reduced = useReducedMotion();
  const group = useId();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const [text, setText] = useState("");
  const [kind, setKind] = useState<KindId | null>(null);
  const [trayOpen, setTrayOpen] = useState(true);
  const [hovered, setHovered] = useState<KindId | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuHover, setMenuHover] = useState<number | null>(null);
  const [spins, setSpins] = useState(0);
  /* bumps on every send, so the fan starts over and rises out of the field again */
  const [round, setRound] = useState(0);

  const picked = kind ? KINDS.find((k) => k.id === kind)! : null;
  const fanUp = trayOpen && kind === null;
  const canSend = text.trim().length > 0 && !busy;

  const focusField = () => inputRef.current?.focus({ preventScroll: true });

  useEffect(() => {
    focusField();
  }, []);

  const pick = (id: KindId) => {
    setHovered(null);
    setMenuOpen(false);
    setKind(id);
    focusField();
  };

  const clearKind = () => {
    setKind(null);
    setTrayOpen(true);
    focusField();
  };

  const send = (e?: FormEvent) => {
    e?.preventDefault();
    if (!canSend) return;
    onSend?.({ text: text.trim(), kind: picked });
    /* back to where it started: an empty field, and the cards up out of it */
    setText("");
    setKind(null);
    setTrayOpen(true);
    setHovered(null);
    setMenuOpen(false);
    setRound((n) => n + 1);
  };

  const onInputKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && kind) {
      e.preventDefault();
      clearKind();
    } else if (e.key === "Backspace" && kind && text === "") {
      clearKind();
    }
  };

  return (
    <div className="pcmp" data-theme={theme}>
      <LayoutGroup id={`pcmp-${group}`}>
        <form className="pcmp__row" onSubmit={send}>
          <div className="pcmp__side">
            <SpacePill
              spaces={spaces}
              space={space}
              open={menuOpen}
              hover={menuHover}
              onToggle={() => setMenuOpen((o) => !o)}
              onClose={() => setMenuOpen(false)}
              onHover={setMenuHover}
              onPick={(id) => {
                onSpace(id);
                setMenuOpen(false);
                focusField();
              }}
            />
          </div>

          <div className="pcmp__fieldWrap">
            <div className="pcmp__field">
              {/* the quick actions, fanned out behind the field */}
              <div className="pcmp__fan" key={round} onPointerLeave={() => setHovered(null)}>
                {KINDS.map((a, i) => {
                  const lifted = hovered === a.id;
                  const h = hovered ? KINDS.findIndex((x) => x.id === hovered) : -1;
                  /* neighbours lean away from the card being looked at */
                  const lean = h < 0 || h === i ? 0 : i < h ? -1 : 1;
                  const near = h >= 0 && Math.abs(h - i) === 1;
                  const sinking = a.id === kind;
                  return (
                    <motion.button
                      key={a.id}
                      type="button"
                      className="pcmp__card"
                      style={{ left: `calc(${CENTRES[i]}% - var(--pcmp-card-w) / 2)`, zIndex: lifted ? 10 : a.layer, ["--pcmp-k" as string]: a.color }}
                      aria-label={`Make a ${a.label.toLowerCase()}`}
                      tabIndex={fanUp ? 0 : -1}
                      aria-hidden={!fanUp}
                      onPointerEnter={(e) => e.pointerType === "mouse" && fanUp && setHovered(a.id)}
                      onFocus={() => fanUp && setHovered(a.id)}
                      onBlur={() => setHovered(null)}
                      onClick={() => fanUp && pick(a.id)}
                      /* below the field's middle the fan is clipped, so a card here is inside the field */
                      initial={reduced ? false : { y: "115%", rotate: 0, scale: 0.92 }}
                      animate={
                        fanUp
                          ? {
                              y: -a.rise + (lifted ? -16 : near ? -3 : 0),
                              x: lean * (near ? 10 : 4),
                              rotate: lifted ? a.tilt * 0.3 : a.tilt + lean * (near ? 1.5 : 0.5),
                              scale: lifted ? 1.05 : 1,
                              opacity: 1,
                            }
                          : { y: "115%", x: 0, rotate: 0, scale: 0.92, opacity: reduced ? 0 : 1 }
                      }
                      transition={{
                        ...morph,
                        /* rising, they come up one after another; sinking, the picked one goes last */
                        delay: reduced ? 0 : fanUp ? (hovered ? 0 : 0.05 + i * 0.045) : sinking ? 0.06 : 0,
                        opacity: fade(),
                      }}
                      whileTap={reduced || !fanUp ? undefined : { scale: 0.97, y: -10 - a.rise }}
                    >
                      <span className="pcmp__cardFace">
                        <span className="pcmp__label">
                          <ItemIcon type={a.type} className="pcmp__labelIcon" />
                          {a.label}
                        </span>
                        <span className="pcmp__artBox">
                          <CardArt id={a.id} live={lifted} />
                        </span>
                      </span>
                    </motion.button>
                  );
                })}
              </div>

              {/* the field itself */}
              <div className="pcmp__bar">
                <motion.div
                  className="pcmp__typer"
                  initial={reduced ? { opacity: 0 } : { ...blurIn, y: 6 }}
                  animate={{ ...blurOut, y: 0 }}
                  transition={{ ...morph, opacity: fade(), filter: fade() }}
                >
                  <AnimatePresence mode="popLayout" initial={false}>
                    {picked && (
                      <motion.button
                        key={picked.id}
                        type="button"
                        className="pcmp__chip"
                        onClick={clearKind}
                        aria-label={`${picked.label} — remove`}
                        initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6, y: -10, filter: "blur(6px)" }}
                        animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
                        exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.7, filter: "blur(6px)" }}
                        transition={{
                          ...morph,
                          delay: reduced ? 0 : 0.12,
                          opacity: fade(reduced ? 0 : 0.12),
                          filter: fade(reduced ? 0 : 0.12),
                        }}
                        whileTap={reduced ? undefined : { scale: 0.94 }}
                      >
                        <ItemIcon type={picked.type} className="pcmp__chipIcon" />
                        <span>{picked.label}</span>
                        <svg className="pcmp__chipX" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                          <path d="m3.5 3.5 5 5m0-5-5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                        </svg>
                      </motion.button>
                    )}
                  </AnimatePresence>

                  <motion.div className="pcmp__inputWrap" layout="position" transition={morph}>
                    <label htmlFor={inputId} className="pcmp__sr">
                      Ask artifact
                    </label>
                    <input
                      ref={inputRef}
                      id={inputId}
                      className="pcmp__input"
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      onKeyDown={onInputKey}
                      readOnly={busy}
                      autoComplete="off"
                    />
                    {/* the placeholder, drawn so it can change through a blur */}
                    <AnimatePresence mode="popLayout" initial={false}>
                      {text === "" && (
                        <motion.span
                          key={picked?.placeholder ?? "Ask anything"}
                          className="pcmp__placeholder"
                          aria-hidden="true"
                          initial={reduced ? { opacity: 0 } : { opacity: 0, x: 8, filter: "blur(4px)" }}
                          animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
                          exit={reduced ? { opacity: 0 } : { opacity: 0, x: -8, filter: "blur(4px)" }}
                          transition={{ ...morph, opacity: fade(), filter: fade() }}
                        >
                          {picked?.placeholder ?? "Ask anything"}
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </motion.div>

                  <div className="pcmp__tools">
                    <motion.button
                      type="button"
                      className="pcmp__tool"
                      aria-label={fanUp ? "Hide the quick actions" : "Show the quick actions"}
                      aria-expanded={fanUp}
                      disabled={busy}
                      onClick={() => {
                        setSpins((n) => n + 1);
                        if (kind) clearKind();
                        else setTrayOpen((o) => !o);
                      }}
                      whileTap={reduced ? undefined : { scale: 0.86 }}
                      transition={morph}
                    >
                      <motion.svg
                        viewBox="0 0 20 20"
                        fill="none"
                        aria-hidden="true"
                        animate={{ rotate: spins * 90 }}
                        transition={morph}
                      >
                        <path d="M10 3.75v12.5M3.75 10h12.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                      </motion.svg>
                    </motion.button>

                    {/* send, inside the field: it fills once there is something to send */}
                    <motion.button
                      type="submit"
                      className="pcmp__send"
                      aria-label="Send"
                      disabled={!canSend}
                      data-ready={canSend || undefined}
                      whileTap={reduced || !canSend ? undefined : { scale: 0.88 }}
                      transition={morph}
                    >
                      <motion.svg
                        viewBox="0 0 16 16"
                        fill="none"
                        aria-hidden="true"
                        animate={canSend && !reduced ? { y: [0, -1.5, 0] } : { y: 0 }}
                        transition={{ duration: 0.35, ease: "easeOut" }}
                      >
                        <path d="M8 12.75V3.5M4 7.5l4-4 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      </motion.svg>
                    </motion.button>
                  </div>
                </motion.div>
              </div>
            </div>
          </div>
        </form>
      </LayoutGroup>
    </div>
  );
}

/* ------------------------------------------------------------ space pill -- */

/*
 * Pin UI's model pill and its list, picking the space: "New space" first, then the person's spaces. The list is a
 * SelectionList in small: one grey square shared through a layout id follows the pointer from row to row, and the check
 * sits on the space picked. The pill's name swaps through a blur and the pill eases to the new name's width.
 */
function SpacePill({
  spaces,
  space,
  open,
  hover,
  onToggle,
  onClose,
  onHover,
  onPick,
}: {
  spaces: ComposerSpace[];
  space: string | null;
  open: boolean;
  hover: number | null;
  onToggle: () => void;
  onClose: () => void;
  onHover: (i: number | null) => void;
  onPick: (id: string | null) => void;
}) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const options: Array<{ id: string | null; name: string; note: string; mark?: ReactNode }> = [
    { id: null, name: "New space", note: "Named from your request" },
    ...spaces.map((s) => ({ id: s.id, name: s.title, note: s.note ?? "", mark: s.mark })),
  ];
  const current = options.findIndex((o) => o.id === space);
  const name = options[current < 0 ? 0 : current].name;
  const mark = options[current < 0 ? 0 : current].mark;

  /* a press anywhere else, or Escape, closes the list */
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open, onClose]);

  return (
    <div className="pcmp__model" ref={ref}>
      <motion.button
        type="button"
        className="pcmp__pill"
        layout
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Space: ${name}`}
        onClick={onToggle}
        whileTap={reduced ? undefined : { scale: 0.95 }}
        transition={morph}
      >
        {mark ? (
          <motion.span layout="position" className="pcmp__petals" style={{ display: "grid" }}>
            {mark}
          </motion.span>
        ) : (
          <motion.svg
            className="pcmp__petals"
            layout="position"
            viewBox="0 0 16 16"
            aria-hidden="true"
            animate={{ rotate: Math.max(current, 0) * 60 }}
            transition={morph}
          >
            {/* six round petals about a hollow centre */}
            {Array.from({ length: 6 }, (_, i) => (
              <circle key={i} cx="8" cy="3.9" r="2.6" fill="currentColor" transform={`rotate(${i * 60} 8 8)`} />
            ))}
            <circle cx="8" cy="8" r="2" fill="var(--pcmp-pill)" />
          </motion.svg>
        )}
        <span className="pcmp__pillName">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={name}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6, filter: "blur(4px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6, filter: "blur(4px)" }}
              transition={{ ...morph, opacity: fade(), filter: fade() }}
            >
              {name}
            </motion.span>
          </AnimatePresence>
        </span>
        <motion.svg
          className="pcmp__caret"
          layout="position"
          viewBox="0 0 10 10"
          fill="none"
          aria-hidden="true"
          animate={{ rotate: open ? 180 : 0 }}
          transition={morph}
        >
          <path d="m2.5 4 2.5 2.5L7.5 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </motion.svg>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={menuId}
            className="pcmp__menu"
            role="listbox"
            aria-label="Space"
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: -4, filter: "blur(6px)" }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -4, filter: "blur(6px)" }}
            transition={{ ...morph, opacity: fade(), filter: fade() }}
            onPointerLeave={() => onHover(null)}
          >
            {options.map((m, i) => (
              <motion.button
                key={m.id ?? "new"}
                type="button"
                role="option"
                aria-selected={m.id === space}
                className="pcmp__option"
                onPointerEnter={() => onHover(i)}
                onFocus={() => onHover(i)}
                onClick={() => onPick(m.id)}
                initial={reduced ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  ...morph,
                  opacity: fade(reduced ? 0 : 0.03 + Math.min(i, 8) * 0.03),
                  y: { ...morph, delay: reduced ? 0 : 0.03 + Math.min(i, 8) * 0.03 },
                }}
              >
                {hover === i && <motion.span layoutId="pcmp-option-hover" className="pcmp__optionHover" transition={morph} />}
                <span className="pcmp__optionText">
                  <span className="pcmp__optionName">{m.name}</span>
                  {m.note && <span className="pcmp__optionNote">{m.note}</span>}
                </span>
                {m.id === space && (
                  <motion.svg
                    layoutId="pcmp-option-check"
                    className="pcmp__check"
                    viewBox="0 0 14 14"
                    fill="none"
                    aria-hidden="true"
                    transition={morph}
                  >
                    <path d="m3 7.4 2.6 2.6L11 4.4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                  </motion.svg>
                )}
              </motion.button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ------------------------------------------------------------- card art -- */

/*
 * Each card's drawing: a small preview of the item, in grey lines with one touch of the kind's color (--pcmp-k).
 * Hovered, it comes to life.
 */
function CardArt({ id, live }: { id: KindId; live: boolean }) {
  const reduced = useReducedMotion();
  const go = live && !reduced;
  const grow = (i: number) => (go ? { duration: 0.45, ease: [0.2, 0, 0, 1] as const, delay: i * 0.05 } : morph);

  /* a workflow: three steps joined, the middle one in color */
  if (id === "workflow") {
    return (
      <svg className="pcmp__art" viewBox="0 0 80 52" fill="none" aria-hidden="true">
        <motion.path d="M22 26h36" stroke="var(--pcmp-line)" strokeWidth="2" initial={false} animate={go ? { pathLength: [0.3, 1] } : { pathLength: 1 }} transition={grow(0)} />
        <rect x="4" y="17" width="18" height="18" rx="5" fill="var(--pcmp-card)" stroke="var(--pcmp-line)" strokeWidth="2" />
        <motion.rect x="31" y="15" width="18" height="22" rx="5" fill="var(--pcmp-k)" fillOpacity="0.12" stroke="var(--pcmp-k)" strokeWidth="2" animate={go ? { y: -2 } : { y: 0 }} transition={morph} />
        <rect x="58" y="17" width="18" height="18" rx="5" fill="var(--pcmp-card)" stroke="var(--pcmp-line)" strokeWidth="2" />
      </svg>
    );
  }

  /* a sheet: a table, its header row in color */
  if (id === "sheet") {
    return (
      <svg className="pcmp__art" viewBox="0 0 80 52" fill="none" aria-hidden="true">
        <rect x="4" y="4" width="72" height="44" rx="5" fill="var(--pcmp-card)" stroke="var(--pcmp-line)" strokeWidth="2" />
        <path d="M5 4h70a1 1 0 0 1 1 1v8H4V5a1 1 0 0 1 1-1Z" fill="var(--pcmp-k)" fillOpacity="0.14" />
        <path d="M4 13h72M4 25h72M4 37h72M28 4v44M52 4v44" stroke="var(--pcmp-line)" strokeWidth="1.5" />
        {[0, 1, 2].map((i) => (
          <motion.rect key={i} x={33 + i * 0} y={17 + i * 12} width="14" height="4" rx="2" fill="var(--pcmp-ink-soft)" initial={false} animate={go ? { scaleX: [0.2, 1] } : { scaleX: 1 }} style={{ transformBox: "fill-box", transformOrigin: "0% 50%" }} transition={grow(i)} />
        ))}
      </svg>
    );
  }

  /* a dashboard: a number, and bars, the newest in color */
  if (id === "dashboard") {
    const bars = [16, 24, 20, 30];
    return (
      <svg className="pcmp__art" viewBox="0 0 80 52" fill="none" aria-hidden="true">
        <rect x="4" y="4" width="22" height="5" rx="2.5" fill="var(--pcmp-ink-soft)" />
        <rect x="4" y="13" width="14" height="4" rx="2" fill="var(--pcmp-line)" />
        <path d="M4 48h72" stroke="var(--pcmp-line)" strokeWidth="1.5" />
        {bars.map((h, i) => (
          <motion.rect
            key={i}
            x={36 + i * 10}
            y={46 - h}
            width="7"
            height={h}
            rx="2"
            fill={i === bars.length - 1 ? "var(--pcmp-k)" : "var(--pcmp-line)"}
            style={{ transformBox: "fill-box", transformOrigin: "50% 100%" }}
            initial={false}
            animate={go ? { scaleY: [0.2, 1] } : { scaleY: 1 }}
            transition={grow(i)}
          />
        ))}
      </svg>
    );
  }

  /* a deck: a slide, its title and a figure in color, the next slide behind */
  if (id === "deck") {
    return (
      <svg className="pcmp__art" viewBox="0 0 80 52" fill="none" aria-hidden="true">
        <motion.rect x="12" y="2" width="64" height="40" rx="5" fill="var(--pcmp-soft)" stroke="var(--pcmp-line)" strokeWidth="1.5" animate={go ? { x: 16, y: 0 } : { x: 12, y: 2 }} transition={morph} />
        <motion.g animate={go ? { y: -2 } : { y: 0 }} transition={morph}>
          <rect x="4" y="9" width="64" height="40" rx="5" fill="var(--pcmp-card)" stroke="var(--pcmp-line)" strokeWidth="2" />
          <rect x="11" y="17" width="26" height="5" rx="2.5" fill="var(--pcmp-ink-soft)" />
          <rect x="11" y="27" width="18" height="3.5" rx="1.75" fill="var(--pcmp-line)" />
          <rect x="11" y="34" width="22" height="3.5" rx="1.75" fill="var(--pcmp-line)" />
          <rect x="43" y="17" width="18" height="24" rx="3" fill="var(--pcmp-k)" fillOpacity="0.16" stroke="var(--pcmp-k)" strokeWidth="1.5" />
        </motion.g>
      </svg>
    );
  }

  /* a report: a page, its heading, its text, and a small chart in color */
  return (
    <svg className="pcmp__art" viewBox="0 0 80 52" fill="none" aria-hidden="true">
      <motion.g animate={go ? { y: -2 } : { y: 0 }} transition={morph}>
        <rect x="12" y="2" width="56" height="54" rx="5" fill="var(--pcmp-card)" stroke="var(--pcmp-line)" strokeWidth="2" />
        <rect x="19" y="9" width="28" height="5" rx="2.5" fill="var(--pcmp-ink-soft)" />
        <rect x="19" y="19" width="42" height="3.5" rx="1.75" fill="var(--pcmp-line)" />
        <rect x="19" y="26" width="36" height="3.5" rx="1.75" fill="var(--pcmp-line)" />
        {[8, 13, 10].map((h, i) => (
          <motion.rect
            key={i}
            x={19 + i * 8}
            y={48 - h}
            width="5"
            height={h}
            rx="1.5"
            fill="var(--pcmp-k)"
            fillOpacity={i === 1 ? 1 : 0.35}
            style={{ transformBox: "fill-box", transformOrigin: "50% 100%" }}
            initial={false}
            animate={go ? { scaleY: [0.2, 1] } : { scaleY: 1 }}
            transition={grow(i)}
          />
        ))}
      </motion.g>
    </svg>
  );
}
