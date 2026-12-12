export class RequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function send<T>(path: string, method: string, data?: unknown): Promise<T> {
  const response = await fetch("/api/" + path, {
    method, cache: "no-store",
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const result = response.status === 204 ? null : await response.json();
  if (!response.ok) throw new RequestError(response.status, result?.error?.message || "Не удалось выполнить запрос.");
  return result;
}
