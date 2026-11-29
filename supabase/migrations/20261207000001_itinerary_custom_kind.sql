-- =============================================================================
-- Gato a Bordo — tipo personalizado no item do roteiro
-- =============================================================================
-- Além dos cinco tipos fixos (`kind`), o item pode ter um nome de tipo escolhido pelo grupo
-- ("Show", "Mergulho"). Fica em `kind_label`, só com `kind = 'other'`: quem não conhece o nome
-- (um cliente antigo) continua vendo "Outro", e os filtros por `kind` seguem valendo.
--
-- Não há tabela de tipos: os tipos já usados na viagem saem dos próprios itens
-- (`select distinct kind_label`), sem RLS nova.
--
-- Erros:
--   23514 check itinerary_items_kind_label_valid: nome vazio, com mais de 40 caracteres
--         ou com `kind` diferente de 'other'.
-- =============================================================================

alter table public.itinerary_items
  add column kind_label text;

alter table public.itinerary_items
  add constraint itinerary_items_kind_label_valid
    check (
      kind_label is null
      or (
        kind = 'other'
        and kind_label = btrim(kind_label)
        and char_length(kind_label) between 1 and 40
      )
    );

comment on column public.itinerary_items.kind_label is
  'Nome de tipo escolhido pelo grupo (ex.: "Show"); só com kind = ''other''. NULL = o tipo fixo.';

-- Só a coluna nova: os privilégios de coluna da migration do roteiro continuam iguais.
grant insert (kind_label) on table public.itinerary_items to authenticated;
grant update (kind_label) on table public.itinerary_items to authenticated;
