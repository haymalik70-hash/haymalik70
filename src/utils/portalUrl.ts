export function normalizeStandaloneOrigin(rawUrl: string): string {
  const clean = rawUrl.trim().replace(/\/+$/, '');
  if (!clean) return '';
  try {
    const parsed = new URL(clean);
    if (parsed.hostname.startsWith('ais-dev-')) {
      parsed.hostname = `ais-pre-${parsed.hostname.slice('ais-dev-'.length)}`;
    }
    return parsed.origin;
  } catch {
    return clean;
  }
}

export function getPublicPortalOrigin(): string {
  const envPublicOrigin =
    typeof import.meta !== 'undefined'
      ? normalizeStandaloneOrigin(
          String(
            (import.meta as unknown as { env?: Record<string, string | undefined> }).env
              ?.VITE_PUBLIC_APP_URL ?? ''
          )
        )
      : '';
  if (envPublicOrigin) return envPublicOrigin;

  if (typeof window === 'undefined') return '';
  const { origin, protocol, hostname, port } = window.location;
  if (hostname.startsWith('ais-dev-')) {
    const sharedHostname = `ais-pre-${hostname.slice('ais-dev-'.length)}`;
    return `${protocol}//${sharedHostname}${port ? `:${port}` : ''}`;
  }
  return origin;
}

export function getStandaloneAppUrl(pathAndQuery = '/'): string {
  const normalizedPath = pathAndQuery.startsWith('/') ? pathAndQuery : `/${pathAndQuery}`;
  const base = getPublicPortalOrigin();
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

export function getPublicBookingUrl(pathAndQuery = '/book'): string {
  return getStandaloneAppUrl(pathAndQuery);
}
