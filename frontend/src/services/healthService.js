import { getDefaultApiUrl } from '../config/api';

const REQUEST_TIMEOUT_MS = 6000;

/**
 * Query the FastAPI /health endpoint and return parsed connectivity diagnostics.
 */
export async function fetchBackendHealth(baseUrl = getDefaultApiUrl()) {
  const normalizedUrl = baseUrl.trim().replace(/\/+$/, '');
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${normalizedUrl}/health`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(
        payload?.detail?.status || `Backend returned HTTP ${response.status}`
      );
    }

    return payload;
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error(`Request timed out after ${REQUEST_TIMEOUT_MS / 1000}s`);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}
