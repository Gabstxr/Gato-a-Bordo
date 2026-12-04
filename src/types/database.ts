// Gerado por `supabase gen types typescript` (schema public); não edite à mão. Gerado em
// 28/11/2026 do projeto ligado (`npx supabase gen types --lang typescript --remote --schema public`,
// sem Docker para `npm run db:types`). Ao regenerar, reaplique os ajustes marcados com
// "Ajuste manual" (hoje só get_trip_invite.Returns) e recoloque estes comentários.
//
// trip_invites.token_hash aparece no Row porque o gen types lista todas as colunas, mas a
// leitura é NEGADA por GRANT de coluna: nunca selecione token_hash nem use `.select()` /
// `select('*')` nessa tabela (dá "permission denied"); liste as colunas explicitamente.
// Pela API, a única escrita em trip_invites é `update({ revoked_at })` pelo owner; a criação
// é pela RPC create_trip_invite. trip_members não aceita mais INSERT pela API.
//
// Financeiro: expenses e expense_splits NÃO aceitam INSERT/UPDATE pela API; grave pelas RPCs
// create_expense/update_expense (p_splits: [{ user_id, amount_cents, shares? }]) e apague com
// `delete` em expenses (owner/editor). settlements: insert (sem created_by) e delete, sem
// update. trip_members: owner/editor alteram só household_id por `update`, sem mudar role.
// amount_cents (bigint) chega como number; o banco limita os valores a 10^12 (< 2^53).
// Conta conjunta: create_expense/update_expense aceitam p_paid_by_household_id (opcional,
// default null). Para despesa individual, OMITA o parâmetro (o tipo não aceita null);
// update_expense sem ele grava paid_by_household_id = null.
// create_expense aceita p_expense_id (opcional, migration 20261203000001): id gerado no cliente
// e reenviado em toda tentativa; o reenvio igual devolve o mesmo id sem duplicar, o diferente
// dá expense_already_saved, e id de outra viagem ou autor dá expense_id_conflict.
// expenses.extra_people (migration 20261209000001): pessoas fora do app na divisão igual
// (0..50); create_expense/update_expense aceitam p_extra_people (opcional, default 0). Com
// pessoas de fora, as partes somam até o total; a diferença fica com quem pagou.
// settlements.confirmed_at/confirmed_by: confirmação de recebimento (sempre juntos); null =
// pendente. O banco confirma sozinho quando quem registra é o recebedor; o cliente nunca envia.
// Capa: cover_path (upload) e cover_url (Unsplash) são exclusivos; ao trocar de fonte, zere a
// outra no mesmo update. cover_url exige cover_credit_name e cover_credit_url.
// Lugares (trip_places): insert/update/delete direto por owner/editor; membros leem. O Insert e
// o Update abaixo listam todas as colunas (formato do gen types), mas a API só aceita no insert
// trip_id, name, category, address, area, google_place_id, lat, lng, notes, visited_at (e
// created_by, que pode ser omitido: o default é auth.uid()); no update, as mesmas sem trip_id
// e created_by. id, created_at e updated_at nunca são enviados. category é texto com check
// (food | attraction | museum | viewpoint | nature | shopping | nightlife | lodging | other).
// Roteiro (itinerary_items): insert/update/delete direto por owner/editor; membros leem. A API
// só aceita no insert trip_id, day, starts_at_time, ends_at_time, title, kind, place_id,
// location_text, booking_ref, notes, position (e created_by, omitível: default auth.uid()); no
// update, as mesmas sem trip_id e created_by. position: omita no insert (default 0) para ir ao
// fim do dia; no update, `position: 0` manda para o fim do dia, e trocar `day` sem mandar
// position também (para uma posição exata noutro dia: troque o day e chame a RPC). kind é texto com check
// (activity | meal | transport | lodging | other). Horários 'HH:MM[:SS]'; day 'YYYY-MM-DD'.
// Reordenar um dia: rpc('reorder_itinerary_day', { p_trip_id, p_day, p_item_ids }).
// Diário (journal_entries): qualquer membro (inclusive viewer) lê e cria; só o autor edita;
// autor ou owner apagam. No insert a API aceita id (gere no cliente com crypto.randomUUID()),
// trip_id, day, title, body, photo_paths (e created_by, omitível); no update, day, title, body
// e photo_paths. photo_paths: até 6, cada um '<trip_id>/<id>/<nome>.(jpg|jpeg|png|webp)' no
// bucket trip-journal. Crie a entrada SEM fotos, suba os arquivos e depois atualize
// photo_paths: o Storage recusa upload para entrada que ainda não existe.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '14.18'
  }
  public: {
    Tables: {
      expense_splits: {
        Row: {
          amount_cents: number
          expense_id: string
          shares: number | null
          trip_id: string
          user_id: string
        }
        Insert: {
          amount_cents: number
          expense_id: string
          shares?: number | null
          trip_id: string
          user_id: string
        }
        Update: {
          amount_cents?: number
          expense_id?: string
          shares?: number | null
          trip_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'expense_splits_expense_fkey'
            columns: ['expense_id', 'trip_id']
            isOneToOne: false
            referencedRelation: 'expenses'
            referencedColumns: ['id', 'trip_id']
          },
          {
            foreignKeyName: 'expense_splits_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'expense_splits_user_member_fkey'
            columns: ['trip_id', 'user_id']
            isOneToOne: false
            referencedRelation: 'trip_members'
            referencedColumns: ['trip_id', 'user_id']
          },
        ]
      }
      expenses: {
        Row: {
          amount_cents: number
          category: string
          created_at: string
          created_by: string | null
          description: string
          extra_people: number
          id: string
          paid_by: string
          paid_by_household_id: string | null
          spent_on: string
          split_mode: Database['public']['Enums']['expense_split_mode']
          trip_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          amount_cents: number
          category: string
          created_at?: string
          created_by?: string | null
          description: string
          extra_people?: number
          id?: string
          paid_by: string
          paid_by_household_id?: string | null
          spent_on: string
          split_mode: Database['public']['Enums']['expense_split_mode']
          trip_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          amount_cents?: number
          category?: string
          created_at?: string
          created_by?: string | null
          description?: string
          extra_people?: number
          id?: string
          paid_by?: string
          paid_by_household_id?: string | null
          spent_on?: string
          split_mode?: Database['public']['Enums']['expense_split_mode']
          trip_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'expenses_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'expenses_paid_by_fkey'
            columns: ['paid_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'expenses_paid_by_household_fkey'
            columns: ['paid_by_household_id', 'trip_id']
            isOneToOne: false
            referencedRelation: 'trip_households'
            referencedColumns: ['id', 'trip_id']
          },
          {
            foreignKeyName: 'expenses_paid_by_member_fkey'
            columns: ['trip_id', 'paid_by']
            isOneToOne: false
            referencedRelation: 'trip_members'
            referencedColumns: ['trip_id', 'user_id']
          },
          {
            foreignKeyName: 'expenses_trip_id_fkey'
            columns: ['trip_id']
            isOneToOne: false
            referencedRelation: 'trips'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'expenses_updated_by_fkey'
            columns: ['updated_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      itinerary_items: {
        Row: {
          booking_ref: string | null
          created_at: string
          created_by: string | null
          day: string
          ends_at_time: string | null
          id: string
          kind: string
          kind_label: string | null
          location_text: string | null
          notes: string | null
          place_id: string | null
          position: number
          starts_at_time: string | null
          title: string
          trip_id: string
          updated_at: string
        }
        Insert: {
          booking_ref?: string | null
          created_at?: string
          created_by?: string | null
          day: string
          ends_at_time?: string | null
          id?: string
          kind?: string
          kind_label?: string | null
          location_text?: string | null
          notes?: string | null
          place_id?: string | null
          position?: number
          starts_at_time?: string | null
          title: string
          trip_id: string
          updated_at?: string
        }
        Update: {
          booking_ref?: string | null
          created_at?: string
          created_by?: string | null
          day?: string
          ends_at_time?: string | null
          id?: string
          kind?: string
          kind_label?: string | null
          location_text?: string | null
          notes?: string | null
          place_id?: string | null
          position?: number
          starts_at_time?: string | null
          title?: string
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'itinerary_items_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'itinerary_items_place_fkey'
            columns: ['place_id', 'trip_id']
            isOneToOne: false
            referencedRelation: 'trip_places'
            referencedColumns: ['id', 'trip_id']
          },
          {
            foreignKeyName: 'itinerary_items_trip_id_fkey'
            columns: ['trip_id']
            isOneToOne: false
            referencedRelation: 'trips'
            referencedColumns: ['id']
          },
        ]
      }
      journal_entries: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          day: string
          id: string
          photo_paths: string[]
          title: string | null
          trip_id: string
          updated_at: string
        }
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          day: string
          id?: string
          photo_paths?: string[]
          title?: string | null
          trip_id: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          day?: string
          id?: string
          photo_paths?: string[]
          title?: string | null
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'journal_entries_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'journal_entries_trip_id_fkey'
            columns: ['trip_id']
            isOneToOne: false
            referencedRelation: 'trips'
            referencedColumns: ['id']
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string
          deleted_at: string | null
          id: string
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          deleted_at?: string | null
          display_name: string
          id: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          deleted_at?: string | null
          display_name?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      settlements: {
        Row: {
          amount_cents: number
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          created_by: string | null
          from_user_id: string
          id: string
          note: string | null
          paid_at: string
          to_user_id: string
          trip_id: string
        }
        Insert: {
          amount_cents: number
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          created_by?: string | null
          from_user_id: string
          id?: string
          note?: string | null
          paid_at?: string
          to_user_id: string
          trip_id: string
        }
        Update: {
          amount_cents?: number
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          created_by?: string | null
          from_user_id?: string
          id?: string
          note?: string | null
          paid_at?: string
          to_user_id?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'settlements_confirmed_by_fkey'
            columns: ['confirmed_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'settlements_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'settlements_from_member_fkey'
            columns: ['trip_id', 'from_user_id']
            isOneToOne: false
            referencedRelation: 'trip_members'
            referencedColumns: ['trip_id', 'user_id']
          },
          {
            foreignKeyName: 'settlements_from_user_id_fkey'
            columns: ['from_user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'settlements_to_member_fkey'
            columns: ['trip_id', 'to_user_id']
            isOneToOne: false
            referencedRelation: 'trip_members'
            referencedColumns: ['trip_id', 'user_id']
          },
          {
            foreignKeyName: 'settlements_to_user_id_fkey'
            columns: ['to_user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'settlements_trip_id_fkey'
            columns: ['trip_id']
            isOneToOne: false
            referencedRelation: 'trips'
            referencedColumns: ['id']
          },
        ]
      }
      trip_households: {
        Row: {
          created_at: string
          id: string
          kind: Database['public']['Enums']['household_kind']
          name: string | null
          trip_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          kind: Database['public']['Enums']['household_kind']
          name?: string | null
          trip_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: Database['public']['Enums']['household_kind']
          name?: string | null
          trip_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'trip_households_trip_id_fkey'
            columns: ['trip_id']
            isOneToOne: false
            referencedRelation: 'trips'
            referencedColumns: ['id']
          },
        ]
      }
      trip_invites: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          created_at: string
          created_by: string
          expires_at: string
          id: string
          revoked_at: string | null
          role: Database['public']['Enums']['trip_role']
          token_hash: string
          trip_id: string
        }
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          revoked_at?: string | null
          role: Database['public']['Enums']['trip_role']
          token_hash: string
          trip_id: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          revoked_at?: string | null
          role?: Database['public']['Enums']['trip_role']
          token_hash?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'trip_invites_accepted_by_fkey'
            columns: ['accepted_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trip_invites_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trip_invites_trip_id_fkey'
            columns: ['trip_id']
            isOneToOne: false
            referencedRelation: 'trips'
            referencedColumns: ['id']
          },
        ]
      }
      trip_members: {
        Row: {
          household_id: string | null
          joined_at: string
          role: Database['public']['Enums']['trip_role']
          trip_id: string
          user_id: string
        }
        Insert: {
          household_id?: string | null
          joined_at?: string
          role?: Database['public']['Enums']['trip_role']
          trip_id: string
          user_id: string
        }
        Update: {
          household_id?: string | null
          joined_at?: string
          role?: Database['public']['Enums']['trip_role']
          trip_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'trip_members_household_fkey'
            columns: ['household_id', 'trip_id']
            isOneToOne: false
            referencedRelation: 'trip_households'
            referencedColumns: ['id', 'trip_id']
          },
          {
            foreignKeyName: 'trip_members_trip_id_fkey'
            columns: ['trip_id']
            isOneToOne: false
            referencedRelation: 'trips'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trip_members_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      trip_places: {
        Row: {
          address: string | null
          area: string | null
          category: string
          created_at: string
          created_by: string | null
          google_place_id: string | null
          id: string
          lat: number | null
          lng: number | null
          name: string
          notes: string | null
          trip_id: string
          updated_at: string
          visited_at: string | null
        }
        Insert: {
          address?: string | null
          area?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          google_place_id?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          name: string
          notes?: string | null
          trip_id: string
          updated_at?: string
          visited_at?: string | null
        }
        Update: {
          address?: string | null
          area?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          google_place_id?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          name?: string
          notes?: string | null
          trip_id?: string
          updated_at?: string
          visited_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'trip_places_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trip_places_trip_id_fkey'
            columns: ['trip_id']
            isOneToOne: false
            referencedRelation: 'trips'
            referencedColumns: ['id']
          },
        ]
      }
      trips: {
        Row: {
          budget_cents: number | null
          cover_credit_name: string | null
          cover_credit_url: string | null
          cover_path: string | null
          cover_url: string | null
          created_at: string
          created_by: string
          currency: string
          destination: string
          end_date: string
          id: string
          start_date: string
          title: string
          updated_at: string
        }
        Insert: {
          budget_cents?: number | null
          cover_credit_name?: string | null
          cover_credit_url?: string | null
          cover_path?: string | null
          cover_url?: string | null
          created_at?: string
          created_by?: string
          currency?: string
          destination: string
          end_date: string
          id?: string
          start_date: string
          title: string
          updated_at?: string
        }
        Update: {
          budget_cents?: number | null
          cover_credit_name?: string | null
          cover_credit_url?: string | null
          cover_path?: string | null
          cover_url?: string | null
          created_at?: string
          created_by?: string
          currency?: string
          destination?: string
          end_date?: string
          id?: string
          start_date?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'trips_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_trip_invite: { Args: { p_token: string }; Returns: string }
      apply_billing_notice: {
        Args: { p_access_until: string; p_user_id: string; p_version: number }
        Returns: boolean
      }
      confirm_settlement: {
        Args: { p_settlement_id: string }
        Returns: undefined
      }
      create_expense: {
        Args: {
          p_amount_cents: number
          p_category: string
          p_description: string
          p_expense_id?: string
          p_extra_people?: number
          p_paid_by: string
          p_paid_by_household_id?: string
          p_spent_on: string
          p_split_mode: Database['public']['Enums']['expense_split_mode']
          p_splits: Json
          p_trip_id: string
        }
        Returns: string
      }
      create_trip_invite: {
        Args: {
          p_role: Database['public']['Enums']['trip_role']
          p_trip_id: string
        }
        Returns: {
          expires_at: string
          invite_id: string
          token: string
        }[]
      }
      get_trip_invite: {
        Args: { p_token: string }
        // Ajuste manual: o gen types marca colunas de RETURNS TABLE como não nulas, mas os
        // dados da viagem vêm null quando status ≠ 'valid' e o usuário não é membro.
        // Reaplicar após regenerar.
        Returns: {
          already_member: boolean
          end_date: string | null
          invited_by_name: string | null
          role: Database['public']['Enums']['trip_role']
          start_date: string | null
          status: string
          trip_destination: string | null
          trip_id: string | null
          trip_title: string | null
        }[]
      }
      reorder_itinerary_day: {
        Args: { p_day: string; p_item_ids: string[]; p_trip_id: string }
        Returns: undefined
      }
      update_expense: {
        Args: {
          p_amount_cents: number
          p_category: string
          p_description: string
          p_expense_id: string
          p_extra_people?: number
          p_paid_by: string
          p_paid_by_household_id?: string
          p_spent_on: string
          p_split_mode: Database['public']['Enums']['expense_split_mode']
          p_splits: Json
        }
        Returns: string
      }
    }
    Enums: {
      expense_split_mode: 'equal' | 'by_amount' | 'by_share'
      household_kind: 'couple' | 'family'
      trip_role: 'owner' | 'editor' | 'viewer'
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      expense_split_mode: ['equal', 'by_amount', 'by_share'],
      household_kind: ['couple', 'family'],
      trip_role: ['owner', 'editor', 'viewer'],
    },
  },
} as const
