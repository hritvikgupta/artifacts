import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function CopyField({ value, mono = true }: { value: string; mono?: boolean }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex items-start gap-2 rounded-lg border bg-muted/50 py-1.5 pr-1.5 pl-3">
      <code className={`min-w-0 flex-1 py-1 text-[13px] break-all whitespace-pre-wrap ${mono ? 'font-mono' : ''}`}>{value}</code>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label="Copy"
        onClick={async () => {
          await navigator.clipboard.writeText(value)
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        }}
      >
        {copied ? <Check /> : <Copy />}
      </Button>
    </div>
  )
}
