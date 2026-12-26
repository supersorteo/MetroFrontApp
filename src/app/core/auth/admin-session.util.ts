export const ADMIN_SESSION_KEY = 'metro_admin_session';
export const OWNER_TOKEN_KEY = 'metro_owner_token';

export function tokenExpiresAtMs(token: string | null | undefined): number | null {
  if (!token) return null;
  const body = token.split('.')[0];
  if (!body) return null;
  try {
    const base64 = body.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const parts = atob(padded).split('|');
    const exp = Number(parts[3]);
    return Number.isFinite(exp) ? exp * 1000 : null;
  } catch {
    return null;
  }
}

export function isTokenValid(token: string | null | undefined): boolean {
  const exp = tokenExpiresAtMs(token);
  return exp !== null && exp > Date.now();
}

export function getAdminToken(): string | null {
  try {
    const raw = localStorage.getItem(ADMIN_SESSION_KEY);
    const token = raw ? JSON.parse(raw)?.token : null;
    return isTokenValid(token) ? token : null;
  } catch {
    return null;
  }
}

export function clearAdminSession(): void {
  localStorage.removeItem(ADMIN_SESSION_KEY);
}

export function getOwnerToken(): string | null {
  const token = sessionStorage.getItem(OWNER_TOKEN_KEY);
  return isTokenValid(token) ? token : null;
}

export function setOwnerToken(token: string): void {
  sessionStorage.setItem(OWNER_TOKEN_KEY, token);
}

export function clearOwnerToken(): void {
  sessionStorage.removeItem(OWNER_TOKEN_KEY);
}
