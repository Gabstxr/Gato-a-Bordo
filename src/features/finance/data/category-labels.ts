import type { ExpenseCategory, HouseholdKind } from './finance-api'

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  hospedagem: 'Hospedagem',
  transporte: 'Transporte',
  alimentacao: 'Alimentação',
  passeios: 'Passeios',
  compras: 'Compras',
  outros: 'Outros',
}

export const HOUSEHOLD_KIND_LABELS: Record<HouseholdKind, string> = {
  couple: 'Casal',
  family: 'Família',
}
