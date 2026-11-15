/**
 * This file is ours. Sim's popover asks whether it sits inside one of Sim's modals; Artifacts has none
 * of those, so the answer is always no. The context is as Sim's modal.tsx declares it.
 */
import * as React from 'react'

export const InsideModalContext = React.createContext(false)
