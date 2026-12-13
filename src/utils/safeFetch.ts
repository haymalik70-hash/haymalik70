export interface SafeJsonResponse<T> {
  ok: boolean;
  status: number;
  data: T | null;
  isRateLimited: boolean;
  errorMessage: string;
}

export function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export async function parseJsonResponseSafe<T>(
  res: Response,
  fallbackError = 'تعذر إتمام الطلب، يرجى المحاولة مرة أخرى.'
): Promise<SafeJsonResponse<T>> {
  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    return {
      ok: false,
      status: res.status,
      data: null,
      isRateLimited: res.status === 429,
      errorMessage: fallbackError,
    };
  }

  const trimmed = rawText.trim();
  const looksLikeRateLimit =
    res.status === 429 || /rate\s*exceeded|too\s*many\s*requests/i.test(trimmed);

  let parsed: T | null = null;
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      parsed = JSON.parse(trimmed) as T;
    } catch {
      parsed = null;
    }
  }

  const serverError =
    parsed &&
    typeof parsed === 'object' &&
    'error' in parsed &&
    typeof (parsed as { error?: unknown }).error === 'string'
      ? String((parsed as { error?: unknown }).error).trim()
      : '';

  if (res.ok && parsed !== null) {
    return {
      ok: true,
      status: res.status,
      data: parsed,
      isRateLimited: false,
      errorMessage: '',
    };
  }

  if (looksLikeRateLimit && !serverError) {
    return {
      ok: false,
      status: res.status || 429,
      data: parsed,
      isRateLimited: true,
      errorMessage:
        'تم إرسال عدد كبير من الطلبات في وقت قصير، يرجى الانتظار ثوانٍ ثم المحاولة مجدداً.',
    };
  }

  return {
    ok: false,
    status: res.status,
    data: parsed,
    isRateLimited: looksLikeRateLimit,
    errorMessage: serverError || fallbackError,
  };
}
