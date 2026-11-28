import { getDefaultApiUrl } from '../config/api';

async function parseError(response) {
  const payload = await response.json().catch(() => null);
  const detail = payload?.detail;
  if (typeof detail === 'string') return detail;
  if (detail?.message) return detail.message;
  if (payload?.message) return payload.message;
  return `Server error (HTTP ${response.status})`;
}

function normalizeUrl(baseUrl = getDefaultApiUrl()) {
  return baseUrl.trim().replace(/\/+$/, '');
}

export async function fetchMemoryItems({ baseUrl, search = '', category } = {}) {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (category && category !== 'All') params.set('category', category);
  const qs = params.toString();

  const response = await fetch(
    `${normalizeUrl(baseUrl)}/memory/items${qs ? `?${qs}` : ''}`,
    { method: 'GET', headers: { Accept: 'application/json' } }
  );
  if (!response.ok) throw new Error(await parseError(response));
  const data = await response.json();
  return data.items || [];
}

export async function createMemoryItem({
  baseUrl,
  title,
  content,
  category = 'Note',
  source = 'User Note',
  isMemoryActive = true,
  sourceKey,
}) {
  const response = await fetch(`${normalizeUrl(baseUrl)}/memory/items`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      title,
      content,
      category,
      source,
      is_memory_active: isMemoryActive,
      source_key: sourceKey || null,
    }),
  });
  if (!response.ok) throw new Error(await parseError(response));
  const data = await response.json();
  return data.item;
}

export async function updateMemoryItem({
  baseUrl,
  itemId,
  title,
  content,
  isMemoryActive,
}) {
  const payload = {};
  if (title !== undefined) payload.title = title;
  if (content !== undefined) payload.content = content;
  if (isMemoryActive !== undefined) payload.is_memory_active = isMemoryActive;

  const response = await fetch(
    `${normalizeUrl(baseUrl)}/memory/items/${itemId}`,
    {
      method: 'PATCH',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );
  if (!response.ok) throw new Error(await parseError(response));
  const data = await response.json();
  return data.item;
}

export async function deleteMemoryItem({ baseUrl, itemId }) {
  const response = await fetch(
    `${normalizeUrl(baseUrl)}/memory/items/${itemId}`,
    {
      method: 'DELETE',
      headers: { Accept: 'application/json' },
    }
  );
  if (!response.ok) throw new Error(await parseError(response));
  return response.json();
}

export async function fetchUserPreferences({ baseUrl } = {}) {
  const response = await fetch(`${normalizeUrl(baseUrl)}/memory/preferences`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(await parseError(response));
  const data = await response.json();
  return data.preferences;
}

export async function updateUserPreferences({ baseUrl, updates }) {
  const response = await fetch(`${normalizeUrl(baseUrl)}/memory/preferences`, {
    method: 'PATCH',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(updates),
  });
  if (!response.ok) throw new Error(await parseError(response));
  const data = await response.json();
  return data.preferences;
}

export async function clearHistoryScope({ baseUrl, scope = 'all' }) {
  const response = await fetch(
    `${normalizeUrl(baseUrl)}/memory/history?scope=${encodeURIComponent(scope)}`,
    {
      method: 'DELETE',
      headers: { Accept: 'application/json' },
    }
  );
  if (!response.ok) throw new Error(await parseError(response));
  return response.json();
}
