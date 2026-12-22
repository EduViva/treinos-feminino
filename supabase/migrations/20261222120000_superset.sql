-- Bi-set: o exercício é feito emendado com o PRÓXIMO do mesmo treino, com um descanso só no fim da volta.
-- Aditiva e segura: o app funciona com ou sem esta coluna (sem ela, o bi-set fica só no aparelho).
-- Aquecimento, troca do dia e bi-set da sessão realizada vão em session_exercises.exercise_snapshot (jsonb).
alter table public.workout_exercises add column if not exists superset_next boolean not null default false;
comment on column public.workout_exercises.superset_next is 'true = emendado com o próximo exercício (bi-set)';
