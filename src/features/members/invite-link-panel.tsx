import { Check, Copy } from 'lucide-react'
import { useRef, useState } from 'react'

import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'

import { ROLE_LABELS, type AssignableRole } from './roles'

type InviteLinkPanelProps = {
  url: string
  role: AssignableRole
  onDismiss: () => void
}

type CopyState = 'idle' | 'copied' | 'manual'

/**
 * Mostra o link do convite uma única vez. "Copiar" usa a Clipboard API; sem ela (ou se for
 * recusada), o texto é selecionado para o usuário copiar com Ctrl+C.
 */
export function InviteLinkPanel({ url, role, onDismiss }: InviteLinkPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [copyState, setCopyState] = useState<CopyState>('idle')

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopyState('copied')
      return
    } catch {
      // Sem Clipboard API ou permissão negada: cai na seleção manual.
    }
    inputRef.current?.focus()
    inputRef.current?.select()
    setCopyState('manual')
  }

  return (
    <div className="mt-8 rounded-lg border border-border bg-card p-5 sm:p-6">
      <p className="mb-4 flex items-center gap-2 text-sm text-muted-foreground">
        Papel do convite: <Badge variant="secondary">{ROLE_LABELS[role]}</Badge>
      </p>
      <FormField
        id="link-do-convite"
        label="Link do convite"
        hint="Vale por 7 dias e só pode ser usado uma vez. Por segurança, este link não será mostrado de novo: copie agora e envie à pessoa."
      >
        {(control) => (
          <Input
            {...control}
            ref={inputRef}
            readOnly
            value={url}
            spellCheck={false}
            onFocus={(event) => {
              event.currentTarget.select()
            }}
          />
        )}
      </FormField>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => void copy()}>
          {copyState === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {copyState === 'copied' ? 'Copiado' : 'Copiar'}
        </Button>
        <Button type="button" variant="ghost" onClick={onDismiss}>
          Ocultar link
        </Button>
      </div>

      <p role="status" className="mt-3 min-h-5 text-sm text-muted-foreground">
        {copyState === 'copied'
          ? 'Link copiado para a área de transferência.'
          : copyState === 'manual'
            ? 'Não foi possível copiar automaticamente. O link está selecionado: copie manualmente (Ctrl+C ou Cmd+C; no celular, toque e segure o texto e escolha Copiar).'
            : ''}
      </p>
    </div>
  )
}
