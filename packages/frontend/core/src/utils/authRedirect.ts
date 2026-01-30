/**
 * Forsion unified login integration.
 * Handles token from redirect, validation against backend, and redirect to login page.
 */

const TOKEN_KEY = 'auth_token';

declare global {
  interface Window {
    __FORSION_AUTH_URL__?: string;
  }
}

function getAuthBaseUrl(): string {
  if (typeof window !== 'undefined' && window.__FORSION_AUTH_URL__) {
    return window.__FORSION_AUTH_URL__;
  }
  return 'http://localhost:3001/auth';
}

/**
 * Initialize auth: read token from URL (return from login page) and persist to localStorage.
 * Call on app startup.
 */
export function initAuth(): boolean {
  if (typeof window === 'undefined') return false;

  const urlParams = new URLSearchParams(window.location.search);
  const tokenFromUrl = urlParams.get('token');

  if (tokenFromUrl) {
    localStorage.setItem(TOKEN_KEY, tokenFromUrl);
    urlParams.delete('token');
    const newUrl = urlParams.toString()
      ? `${window.location.pathname}?${urlParams}`
      : window.location.pathname;
    window.history.replaceState({}, '', newUrl);
    return true;
  }

  return !!localStorage.getItem(TOKEN_KEY);
}

/**
 * Redirect to Forsion unified login page.
 * @param appName - App identifier for analytics (e.g. 'notebase')
 */
export function redirectToLogin(appName?: string): void {
  const currentUrl = encodeURIComponent(window.location.href);
  let authUrl = `${getAuthBaseUrl()}?redirect=${currentUrl}`;
  if (appName) {
    authUrl += `&app=${appName}`;
  }
  window.location.href = authUrl;
}

/**
 * Validate token against backend (e.g. Notebase GET /api/auth/session).
 * If invalid, clear token and redirect to login.
 * @param apiBaseUrl - Backend base URL (e.g. Notebase server URL)
 * @param appName - App identifier for redirect
 * @returns true if valid, false if redirected to login
 */
export async function validateAndRedirect(
  apiBaseUrl: string,
  appName?: string
): Promise<boolean> {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    redirectToLogin(appName);
    return false;
  }

  try {
    const sessionUrl =
      apiBaseUrl === ''
        ? '/api/auth/session'
        : `${apiBaseUrl.replace(/\/$/, '')}/api/auth/session`;
    const res = await fetch(sessionUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json()) as { user?: unknown };
    if (res.ok && data.user) {
      return true;
    }
    localStorage.removeItem(TOKEN_KEY);
    redirectToLogin(appName);
    return false;
  } catch {
    // Network error: allow offline use
    return true;
  }
}

/**
 * Clear auth and redirect to login.
 */
export function logout(appName?: string): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem('current_username');
  redirectToLogin(appName);
}

/**
 * Get current JWT token.
 * Returns null in worker context or when localStorage is unavailable.
 */
export function getToken(): string | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}
