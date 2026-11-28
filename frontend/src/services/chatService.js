import { getDefaultApiUrl } from '../config/api';

const CHAT_TIMEOUT_MS = 30000;

async function parseError(response) {
  const payload = await response.json().catch(() => null);
  const detail = payload?.detail;
  if (typeof detail === 'string') return detail;
  if (detail?.message) return detail.message;
  if (payload?.message) return payload.message;
  return `Server error (HTTP ${response.status})`;
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CHAT_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(await parseError(response));
    }
    return await response.json();
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Chat request timed out. Please check your connection and retry.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeUrl(baseUrl = getDefaultApiUrl()) {
  return baseUrl.trim().replace(/\/+$/, '');
}

export async function fetchConversations({ baseUrl } = {}) {
  const data = await fetchWithTimeout(
    `${normalizeUrl(baseUrl)}/chat/conversations`,
    { method: 'GET', headers: { Accept: 'application/json' } }
  );
  return data.conversations || [];
}

export async function createConversation({
  baseUrl,
  title = 'New Conversation',
  language = 'auto',
} = {}) {
  const data = await fetchWithTimeout(
    `${normalizeUrl(baseUrl)}/chat/conversations`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ title, language }),
    }
  );
  return data.conversation;
}

export async function renameConversation({
  baseUrl,
  conversationId,
  title,
}) {
  const data = await fetchWithTimeout(
    `${normalizeUrl(baseUrl)}/chat/conversations/${conversationId}`,
    {
      method: 'PATCH',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ title }),
    }
  );
  return data.conversation;
}

export async function deleteConversation({ baseUrl, conversationId }) {
  return fetchWithTimeout(
    `${normalizeUrl(baseUrl)}/chat/conversations/${conversationId}`,
    {
      method: 'DELETE',
      headers: { Accept: 'application/json' },
    }
  );
}

export async function sendChatMessage({
  baseUrl,
  conversationId,
  content,
  language = 'auto',
}) {
  return fetchWithTimeout(
    `${normalizeUrl(baseUrl)}/chat/conversations/${conversationId}/messages`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ content, language }),
    }
  );
}

export async function regenerateChatMessage({
  baseUrl,
  conversationId,
  messageId,
  language,
}) {
  return fetchWithTimeout(
    `${normalizeUrl(baseUrl)}/chat/conversations/${conversationId}/messages/${messageId}/regenerate`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(language ? { language } : {}),
    }
  );
}

export async function toggleChatMessageSave({
  baseUrl,
  messageId,
  isSaved,
}) {
  const data = await fetchWithTimeout(
    `${normalizeUrl(baseUrl)}/chat/messages/${messageId}/save`,
    {
      method: 'PATCH',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(isSaved === undefined ? {} : { is_saved: isSaved }),
    }
  );
  return data.message;
}
