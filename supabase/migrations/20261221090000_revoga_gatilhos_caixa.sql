-- Funções de gatilho não devem ser chamadas direto pela API.
revoke execute on function public.fn_trg_entregas_trava(), public.fn_trg_caixa_trava(), public.fn_trg_caixa_mov_trava() from public, anon, authenticated;
