import { z } from 'zod'

import {
  SPLIT_MODES,
  validateExpenseForm,
  type ExpenseRules,
  type ParsedExpense,
} from './expense-form-model'

const participantSchema = z.object({
  included: z.boolean(),
  amount: z.string(),
  shares: z.string(),
})

const expenseFormShape = z.object({
  description: z.string(),
  amount: z.string(),
  category: z.string(),
  spentOn: z.string(),
  paidBy: z.string(),
  paidByHouseholdId: z.string(),
  splitMode: z.enum(SPLIT_MODES),
  participants: z.record(z.string(), participantSchema),
  extraPeople: z.string(),
})

/** Valores como o formulário os guarda (strings e booleanos). */
export type ExpenseFormInput = z.input<typeof expenseFormShape>
/** Valores validados, prontos para gravar. */
export type ExpenseFormValues = ParsedExpense

/**
 * Esquema do formulário de despesa. Todas as regras ficam em `validateExpenseForm` (puro e
 * testável); aqui os problemas viram issues do Zod, cada um no caminho do campo certo.
 */
export function createExpenseFormSchema(rules: ExpenseRules, expenseId = 'nova') {
  return expenseFormShape.transform((raw, ctx): ExpenseFormValues => {
    const result = validateExpenseForm(raw, rules, expenseId)
    if (result.ok) return result.value
    for (const issue of result.issues) {
      ctx.addIssue({ code: 'custom', path: issue.path, message: issue.message })
    }
    return z.NEVER
  })
}
