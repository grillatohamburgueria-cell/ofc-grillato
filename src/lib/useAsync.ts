import { useCallback, useEffect, useState } from 'react'

export type AsyncState<T> = { data: T | undefined; error: string | undefined; loading: boolean; reload: () => void }

/** Executa uma função assíncrona (consulta ao banco) e guarda resultado, erro e carregamento. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []): AsyncState<T> {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps)
  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(undefined)
    run()
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(e?.message ?? String(e)))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [run, tick])
  return { data, error, loading, reload: () => setTick((t) => t + 1) }
}

/** Lança erro do Supabase como exceção, para o useAsync mostrar na tela. */
export function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return (res.data ?? []) as T
}
