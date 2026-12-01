import { NotebookPen } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import { BackLink } from '@/components/back-link'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { useAuth } from '@/features/auth/use-auth'
import { createJournalEntry, updateJournalEntry } from '@/features/journal/data/journal-api'
import { journalErrorMessage } from '@/features/journal/data/journal-errors'
import { useJournalEntry } from '@/features/journal/data/use-journal-entry'
import { useJournalPhotoUrls } from '@/features/journal/data/use-journal-photo-urls'
import { useTripJournal } from '@/features/journal/data/use-trip-journal'
import { buildTripDays } from '@/features/itinerary/data/itinerary-days'
import type { TripbookClient } from '@/lib/supabase'

import {
  JournalEntryForm,
  type JournalSubmitPhotos,
  type JournalSubmitResult,
} from './journal-entry-form'
import {
  defaultJournalDay,
  emptyJournalValues,
  toJournalInput,
  valuesFromEntry,
  type JournalFormValues,
} from './journal-form-schema'
import { failedPhotosWarning, journalWarningState } from './journal-notice'

type JournalScreenProps = {
  tripId: string
  /** `YYYY-MM-DD` */
  startDate: string
  /** `YYYY-MM-DD` */
  endDate: string
  isExample: boolean
  /** Sem `entryId`, cria; com ele, edita. */
  entryId?: string | undefined
}

/** Estados de página (exemplo, sem backend, carregando, erro, permissão) e o formulário. */
export function JournalScreen({
  tripId,
  startDate,
  endDate,
  isExample,
  entryId,
}: JournalScreenProps) {
  const auth = useAuth()

  if (isExample) {
    return (
      <EmptyState
        icon={NotebookPen}
        headingLevel="h3"
        title="Aqui você escreve o diário"
        description={<p>Aqui você guarda uma memória com texto e fotos.</p>}
      />
    )
  }
  if (auth.status !== 'signed-in') return <BackendNotConfigured headingLevel="h3" />
  return (
    <JournalScreenContent
      client={auth.client}
      userId={auth.user.id}
      tripId={tripId}
      startDate={startDate}
      endDate={endDate}
      entryId={entryId}
    />
  )
}

type ContentProps = {
  client: TripbookClient
  userId: string
  tripId: string
  startDate: string
  endDate: string
  entryId: string | undefined
}

function JournalScreenContent({
  client,
  userId,
  tripId,
  startDate,
  endDate,
  entryId,
}: ContentProps) {
  const journal = useTripJournal(client, userId, tripId)
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  // O id da criação nasce uma vez: um reenvio depois de timeout usa o mesmo e não duplica.
  const [newEntryId] = useState(() => crypto.randomUUID())
  const [today] = useState(() => new Date())
  const listTo = `/viagens/${tripId}/diario`
  // Editar volta à página da memória; criar volta à grade.
  const backTo = entryId === undefined ? listTo : `${listTo}/${entryId}`

  // A entrada editada vem de uma busca por id, não da lista (que é limitada).
  const entryResource = useJournalEntry(client, userId, tripId, entryId)
  const entry = entryResource.status === 'ready' ? (entryResource.data ?? undefined) : undefined
  const { urls: photoUrls, refresh: refreshPhoto } = useJournalPhotoUrls(
    client,
    entry?.photoPaths ?? [],
  )
  const editing = entryId !== undefined

  if (journal.status === 'loading' || (editing && entryResource.status === 'loading')) {
    return (
      <div aria-busy="true">
        <span className="sr-only">Carregando…</span>
        <Skeleton className="h-12 w-full" />
        <Skeleton className="mt-4 h-12 w-full" />
        <Skeleton className="mt-4 h-32 w-full" />
      </div>
    )
  }
  if (journal.status === 'error' || (editing && entryResource.status === 'error')) {
    return (
      <ErrorState
        title="Não conseguimos carregar o diário"
        error={journal.status === 'error' ? journal.error : undefined}
        onRetry={() => {
          journal.retry()
          entryResource.retry()
        }}
      />
    )
  }

  // `journal` já está pronto aqui: a leitura de membros e papel é dele.
  if (!journal.isMember) {
    return (
      <EmptyState
        icon={NotebookPen}
        headingLevel="h3"
        title="Só quem está na viagem escreve"
        description={<p>Você não está nesta viagem, então não pode escrever.</p>}
        action={<BackLink to={listTo} label="Voltar ao diário" />}
      />
    )
  }

  if (editing && !entry) {
    return (
      <EmptyState
        icon={NotebookPen}
        headingLevel="h3"
        title="Entrada não encontrada"
        description={<p>Esta entrada não existe mais ou foi apagada por outra pessoa.</p>}
        action={<BackLink to={listTo} label="Voltar ao diário" />}
      />
    )
  }

  if (entry && !journal.canEditEntry(entry)) {
    return (
      <EmptyState
        icon={NotebookPen}
        headingLevel="h3"
        title="Só quem escreveu edita a entrada"
        description={<p>Só quem escreveu muda esta memória. Você pode ler no Diário.</p>}
        action={<BackLink to={backTo} label="Voltar à memória" />}
      />
    )
  }

  // O diário só aceita os dias da viagem (o banco confere o mesmo).
  const dayWindow =
    buildTripDays(startDate, endDate).length > 0 ? { min: startDate, max: endDate } : null

  /** Volta à memória (ou à grade); com fotos que não subiram, leva o aviso junto. */
  function leave(failedPhotos: readonly string[], sent: number) {
    void navigate(
      backTo,
      failedPhotos.length > 0
        ? {
            replace: true,
            state: journalWarningState(
              failedPhotosWarning(failedPhotos, failedPhotos.length === sent),
            ),
          }
        : { replace: true },
    )
  }

  async function save(
    values: JournalFormValues,
    photos: JournalSubmitPhotos,
  ): Promise<JournalSubmitResult> {
    const input = toJournalInput(values)
    const { files, removedPaths, onProgress } = photos

    if (entry) {
      const result = await updateJournalEntry(client, tripId, entry, {
        input,
        files,
        removedPaths,
        onProgress,
      })
      if (!result.ok) {
        return { ok: false, message: journalErrorMessage(result.reason, result.code) }
      }
      leave(result.failedPhotos, files.length)
      return { ok: true }
    }

    const result = await createJournalEntry(client, tripId, {
      id: newEntryId,
      input,
      files,
      onProgress,
    })
    if (!result.ok) {
      const base = journalErrorMessage(result.reason, result.code)
      return {
        ok: false,
        message: result.entryCreated
          ? `${base} O texto da entrada já foi salvo; ao tentar de novo, só as fotos serão reenviadas.`
          : base,
      }
    }
    leave(result.failedPhotos, files.length)
    return { ok: true }
  }

  return (
    <JournalEntryForm
      initialValues={
        entry
          ? valuesFromEntry(entry)
          : emptyJournalValues(defaultJournalDay(searchParams.get('dia'), dayWindow, today))
      }
      editing={entry !== undefined}
      dayWindow={dayWindow}
      existingPhotos={(entry?.photoPaths ?? []).map((path) => ({
        path,
        url: photoUrls.get(path) ?? null,
      }))}
      onExistingPhotoError={refreshPhoto}
      submitLabel={entry ? 'Salvar alterações' : 'Guardar no diário'}
      submittingLabel={entry ? 'Salvando…' : 'Guardando…'}
      cancelTo={backTo}
      onSubmit={save}
    />
  )
}
