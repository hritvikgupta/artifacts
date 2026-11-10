/** Putting the cursor in the ask box from elsewhere (a poll option's "Ask an agent"): done once the box is there. */
export const ASK_FOCUS_EVENT = 'artifacts:ask-focus'

let wanted = false

/** Asks for the cursor in the ask box: now if it is there, else as soon as it opens. */
export function focusAskBox() {
  wanted = true
  window.dispatchEvent(new Event(ASK_FOCUS_EVENT))
}

/** The ask box takes the request (true once), as it opens or hears it. */
export function takeAskFocus() {
  const was = wanted
  wanted = false
  return was
}
