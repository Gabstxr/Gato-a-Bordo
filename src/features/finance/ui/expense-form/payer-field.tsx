import { useController, useFormContext } from 'react-hook-form'

import { FormField } from '@/components/form-field'
import { NativeSelect } from '@/components/ui/native-select'
import type { HouseholdView, MemberView } from '@/features/finance/data/finance-api'

import { payerForHousehold } from './expense-form-model'
import type { ExpenseFormInput, ExpenseFormValues } from './expense-form-schema'

type PayerFieldProps = {
  members: readonly MemberView[]
  households: readonly HouseholdView[]
  currentUserId: string
  /** Valores atuais (`paidBy` e `paidByHouseholdId`). */
  paidBy: string
  paidByHouseholdId: string
  error: string | undefined
}

const PERSON_PREFIX = 'person:'
const HOUSEHOLD_PREFIX = 'household:'

/**
 * "Quem pagou": uma pessoa ou a conta conjunta de um núcleo. Ao escolher a conta conjunta,
 * `paidBy` vira o usuário atual (se estiver no núcleo) ou o primeiro membro por id.
 */
export function PayerField({
  members,
  households,
  currentUserId,
  paidBy,
  paidByHouseholdId,
  error,
}: PayerFieldProps) {
  const { setValue, control: formControl } = useFormContext<
    ExpenseFormInput,
    unknown,
    ExpenseFormValues
  >()
  // `field.ref` leva o foco do submit ao select quando "Quem pagou" tem erro.
  const { field } = useController({ name: 'paidBy', control: formControl })
  const joint = households.filter((household) =>
    members.some((member) => member.householdId === household.id),
  )
  const value =
    paidByHouseholdId === ''
      ? `${PERSON_PREFIX}${paidBy}`
      : `${HOUSEHOLD_PREFIX}${paidByHouseholdId}`

  function change(next: string) {
    if (next.startsWith(HOUSEHOLD_PREFIX)) {
      const householdId = next.slice(HOUSEHOLD_PREFIX.length)
      const payer = payerForHousehold(householdId, members, currentUserId)
      if (payer === null) return
      field.onChange(payer)
      setValue('paidByHouseholdId', householdId, { shouldDirty: true })
    } else if (next.startsWith(PERSON_PREFIX)) {
      field.onChange(next.slice(PERSON_PREFIX.length))
      setValue('paidByHouseholdId', '', { shouldDirty: true })
    }
  }

  return (
    <FormField
      id="despesa-pagador"
      label="Quem pagou"
      hint={
        joint.length > 0
          ? 'Uma pessoa ou a conta conjunta de um grupo; a divisão é feita abaixo.'
          : 'Uma pessoa paga; a divisão é feita abaixo.'
      }
      error={error}
    >
      {(control) => (
        <NativeSelect
          {...control}
          ref={field.ref}
          onBlur={field.onBlur}
          value={value}
          onChange={(event) => {
            change(event.currentTarget.value)
          }}
        >
          <optgroup label="Pessoas">
            {members.map((member) => (
              <option key={member.userId} value={`${PERSON_PREFIX}${member.userId}`}>
                {member.userId === currentUserId
                  ? `${member.displayName} (você)`
                  : member.displayName}
              </option>
            ))}
          </optgroup>
          {joint.length > 0 ? (
            <optgroup label="Contas conjuntas">
              {joint.map((household) => (
                <option key={household.id} value={`${HOUSEHOLD_PREFIX}${household.id}`}>
                  {household.name} (conta conjunta)
                </option>
              ))}
            </optgroup>
          ) : null}
        </NativeSelect>
      )}
    </FormField>
  )
}
