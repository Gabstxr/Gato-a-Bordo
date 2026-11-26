import { BookOpen, MapPin, NotebookPen, Route, Users, Wallet, type LucideIcon } from 'lucide-react'

export type TripModuleSlug =
  'visao-geral' | 'financeiro' | 'roteiro' | 'lugares' | 'diario' | 'pessoas'

export interface TripModule {
  slug: TripModuleSlug
  /** Caminho relativo a `/viagens/:tripId` (`''` = rota index). */
  path: string
  label: string
  icon: LucideIcon
  description: string
  /** O que o caderno vai oferecer (texto descritivo, não dados). */
  upcoming: readonly string[]
}

/** Cadernos que já têm tela própria; os demais mostram o placeholder "Em preparação". */
export const IMPLEMENTED_NOTEBOOKS: ReadonlySet<TripModuleSlug> = new Set([
  'financeiro',
  'roteiro',
  'lugares',
  'diario',
])

export const TRIP_MODULES: readonly TripModule[] = [
  {
    slug: 'visao-geral',
    path: '',
    label: 'Visão geral',
    icon: BookOpen,
    description: 'O resumo da viagem e o caminho para cada caderno.',
    upcoming: [],
  },
  {
    slug: 'financeiro',
    path: 'financeiro',
    label: 'Financeiro',
    icon: Wallet,
    description: 'Despesas do grupo, divisão de custos e orçamento da viagem.',
    upcoming: [
      'Registrar despesas com quem pagou e como dividir',
      'Dividir por pessoa ou por casal',
      'Ver quanto cada um deve ou tem a receber',
      'Acompanhar o orçamento ao longo da viagem',
    ],
  },
  {
    slug: 'roteiro',
    path: 'roteiro',
    label: 'Roteiro',
    icon: Route,
    description: 'O dia a dia da viagem, com horários, trajetos e reservas.',
    upcoming: [
      'Organizar atividades por dia',
      'Guardar horários de voos, trens e reservas',
      'Reordenar os planos quando a viagem mudar',
    ],
  },
  {
    slug: 'lugares',
    path: 'lugares',
    label: 'Lugares',
    icon: MapPin,
    description: 'Os endereços que o grupo quer conhecer, reunidos num só lugar.',
    upcoming: [
      'Salvar restaurantes, museus e mirantes',
      'Marcar o que já foi visitado',
      'Agrupar os lugares por bairro ou cidade',
    ],
  },
  {
    slug: 'diario',
    path: 'diario',
    label: 'Diário',
    icon: NotebookPen,
    description: 'Memórias, fotografias e anotações escritas pelo caminho.',
    upcoming: [
      'Escrever uma entrada para cada dia',
      'Anexar fotografias às lembranças',
      'Reler a viagem como um caderno',
    ],
  },
  {
    slug: 'pessoas',
    path: 'pessoas',
    label: 'Pessoas',
    icon: Users,
    description: 'Quem vai junto, com o papel de cada um, e os convites para o grupo.',
    upcoming: [],
  },
]

/** Os quatro cadernos (todos os módulos menos a visão geral e a aba de pessoas). */
export const TRIP_NOTEBOOKS: readonly TripModule[] = TRIP_MODULES.filter(
  (module) => module.slug !== 'visao-geral' && module.slug !== 'pessoas',
)

/** Numeração editorial dos cadernos: "01", "02"... */
export function notebookNumber(slug: TripModuleSlug): string {
  const index = TRIP_NOTEBOOKS.findIndex((module) => module.slug === slug)
  return String(index + 1).padStart(2, '0')
}

export function getTripModule(slug: TripModuleSlug): TripModule | undefined {
  return TRIP_MODULES.find((module) => module.slug === slug)
}
