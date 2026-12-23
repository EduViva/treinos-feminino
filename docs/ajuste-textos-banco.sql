update public.exercises
set instructions[1] = case slug
  when 'voador-peitoral' then 'Costas apoiadas, mãos nos pegadores.'
  else 'Apoie as mãos no batente, na altura dos ombros, com os cotovelos dobrados.'
end
where origin = 'catalog'
  and slug in ('voador-peitoral', 'alongamento-peitoral-batente')
returning name, instructions[1] as primeiro_passo;
