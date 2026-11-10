/**
 * The one place in the client that calls `fetch` (architecture rule, story 006/001).
 * Every non-2xx answer becomes an ApiError carrying the server's error envelope
 * `{ error: { code, message, details } }`.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** No answer from WeighingMS: the network failed, or something other than our server answered. */
export const NETWORK_UNREACHABLE = 'NETWORK_UNREACHABLE';

interface ErrorEnvelope {
  error: { code: string; message: string; details?: unknown };
}

function isEnvelope(data: unknown): data is ErrorEnvelope {
  if (typeof data !== 'object' || data === null || !('error' in data)) return false;
  const error: unknown = data.error;
  return (
    typeof error === 'object' &&
    error !== null &&
    typeof (error as { code?: unknown }).code === 'string'
  );
}

function parse(text: string): unknown {
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export async function request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, NETWORK_UNREACHABLE, 'Station server not reachable');
  }
  const data = parse(await res.text());
  if (res.ok) return data as T;
  if (isEnvelope(data)) {
    throw new ApiError(res.status, data.error.code, data.error.message, data.error.details);
  }
  // No WeighingMS envelope: e.g. the dev proxy answering because NestJS is down.
  throw new ApiError(res.status, NETWORK_UNREACHABLE, 'Station server not reachable');
}
