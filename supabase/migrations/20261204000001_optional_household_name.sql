-- Nome do núcleo (casal/família) opcional.
--
-- Pedido do produto em 27/11/2026: criar um casal ou família não deve exigir nome. Sem nome
-- (`name is null`), a interface mostra os nomes das pessoas do grupo ("Ana e Beto").
--
--   * `name` passa a aceitar NULL. Com valor, a regra continua: 1 a 60 caracteres, não só
--     espaços. String vazia segue recusada (o cliente envia NULL).
--   * O índice único `trip_households_trip_name_key` (trip_id, lower(btrim(name))) não muda:
--     NULLs são distintos, então vários grupos sem nome convivem na mesma viagem; nomes
--     preenchidos continuam únicos por viagem.
--   * RLS, grants por coluna e triggers não mudam (nenhum lê `name`).

alter table public.trip_households
  alter column name drop not null;

alter table public.trip_households
  drop constraint trip_households_name_length;

alter table public.trip_households
  add constraint trip_households_name_length
    check (name is null or (char_length(btrim(name)) >= 1 and char_length(name) <= 60));

comment on column public.trip_households.name is
  'Nome opcional (1 a 60 caracteres, único por viagem sem diferenciar maiúsculas). NULL: a interface usa os nomes das pessoas.';
