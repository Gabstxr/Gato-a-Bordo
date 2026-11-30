import { useFormContext } from 'react-hook-form'

import { cn } from '@/lib/utils'

import type { SplitModeValue } from './expense-form-model'
import type { ExpenseFormInput, ExpenseFormValues } from './expense-form-schema'

const OPTIONS: readonly { value: SplitModeValue; label: string; description: string }[] = [
  { value: 'equal', label: 'Igual', description: 'Todos pagam a mesma parte.' },
  { value: 'by_amount', label: 'Por valor', description: 'Você define quanto cada um paga.' },
  { value: 'by_share', label: 'Por cotas', description: 'Quem tem mais cotas paga mais.' },
]

/** Escolha do modo de divisão (radios nativos num fieldset). */
export function SplitModeFieldset() {
  const { register } = useFormContext<ExpenseFormInput, unknown, ExpenseFormValues>()

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-sm font-medium">Como dividir</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        {OPTIONS.map((option) => (
          <label
            key={option.value}
            className={cn(
              'flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-input bg-card px-4 py-3 transition-colors',
              'has-checked:border-primary-ink has-checked:bg-primary-soft has-focus-visible:ring-2 has-focus-visible:ring-ring',
            )}
          >
            <input
              type="radio"
              value={option.value}
              {...register('splitMode')}
              className="mt-1 size-4 shrink-0 accent-primary-ink"
            />
            <span className="flex flex-col">
              <span className="text-sm font-medium">{option.label}</span>
              <span className="text-xs leading-relaxed text-muted-foreground">
                {option.description}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
