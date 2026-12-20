-- Cada evento novo do Anota Aí vira pedido no próprio banco, na hora em que chega.
-- A edge function webhook-anotaai continua gravando o evento; o insert dela em pedidos
-- passa a encontrar o pedido já lançado e só registra "ja lancado".
create or replace function public.fn_trg_importar_anotaai()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.fn_importar_evento_anotaai(new.id);
  return null;
end $$;
revoke execute on function public.fn_trg_importar_anotaai() from public, anon, authenticated;

drop trigger if exists trg_importar_anotaai on public.anotaai_eventos;
create trigger trg_importar_anotaai after insert on public.anotaai_eventos
for each row execute function public.fn_trg_importar_anotaai();
