import type { TransientNotice } from '@/hooks/use-transient-notice'
import { cn } from '@/lib/utils'

/**
 * Aviso de sucesso de `useTransientNotice`: região `status` só para leitor de tela (sempre
 * montada, para o anúncio funcionar) e a faixa visível escondida dele, para não ler duas vezes.
 */
export function NoticeBanner({
  notice,
  className,
}: {
  notice: TransientNotice | null
  className?: string
}) {
  return (
    <>
      <p role="status" className="sr-only">
        {notice ? <span key={notice.id}>{notice.text}</span> : null}
      </p>
      {notice ? (
        <p
          aria-hidden="true"
          className={cn('rounded-md bg-primary-soft px-4 py-3 text-sm text-primary-ink', className)}
        >
          {notice.text}
        </p>
      ) : null}
    </>
  )
}
