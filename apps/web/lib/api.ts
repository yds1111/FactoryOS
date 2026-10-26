export class ApiError extends Error { constructor(message: string, readonly status: number) { super(message); } }
export async function api(path: string, method = 'GET', body?: unknown, csrf?: string) {
  const multipart = body instanceof FormData;
  const response = await fetch(`/api${path}`, {
    method, credentials: 'same-origin', cache: 'no-store',
    headers: { ...(!multipart && body ? { 'Content-Type': 'application/json' } : {}), ...(csrf ? { 'x-csrf-token': csrf } : {}) },
    body: body ? multipart ? body : JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) throw new ApiError(typeof data === 'string' ? data : data.message ?? '请求失败', response.status);
  return data;
}
