/**
 * PostgREST / Postgres errors when an RPC is not in the schema yet
 * (deploy before the migration).
 */
export function isMissingRpcError(
  error: { code?: string | null; message?: string | null } | null | undefined,
  functionName: string,
): boolean {
  if (!error) return false
  const code = (error.code ?? "").toUpperCase()
  const message = (error.message ?? "").toLowerCase()
  const needle = functionName.toLowerCase()
  return (
    code === "PGRST202" ||
    (code === "42883" && message.includes(needle)) ||
    (message.includes(needle) && (message.includes("schema cache") || message.includes("could not find")))
  )
}
