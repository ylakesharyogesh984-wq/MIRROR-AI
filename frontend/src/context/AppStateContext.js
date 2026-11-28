import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { BackHandler } from 'react-native';
import { getDefaultApiUrl } from '../config/api';
import { fetchBackendHealth } from '../services/healthService';
import {
  deleteVisionScan,
  fetchVisionScans,
  toggleVisionScanSave,
} from '../services/visionService';
import {
  createConversation,
  deleteConversation,
  fetchConversations,
  regenerateChatMessage,
  renameConversation,
  sendChatMessage,
  toggleChatMessageSave,
} from '../services/chatService';
import {
  deleteDocument,
  fetchDocuments,
  formatFileSize,
  toggleDocumentSave,
} from '../services/documentService';
import {
  clearHistoryScope,
  createMemoryItem,
  deleteMemoryItem,
  fetchMemoryItems,
  fetchUserPreferences,
  updateMemoryItem,
  updateUserPreferences,
} from '../services/memoryService';
import {
  INITIAL_CONVERSATIONS,
  INITIAL_DOCUMENTS,
  INITIAL_SAVED_ITEMS,
  INITIAL_SCANS,
} from '../data/mockData';

const AppStateContext = createContext(null);

function formatTimestamp(raw) {
  if (!raw) return 'Just now';
  // SQLite datetime('now') is "YYYY-MM-DD HH:MM:SS"
  if (raw.length >= 16) {
    return raw.slice(5, 16).replace('T', ' ');
  }
  return raw;
}

function normalizeBackendScan(record) {
  return {
    id: `db-${record.id}`,
    backendId: record.id,
    title: record.title,
    category: record.mode || 'Object',
    mode: record.mode || 'Object',
    language: record.language || 'en',
    timestamp: formatTimestamp(record.created_at),
    confidence: 'Gemini Vision',
    summary: record.what_is_in_image || record.detailed_explanation || '',
    what_is_in_image: record.what_is_in_image,
    detailed_explanation: record.detailed_explanation,
    important_observations: record.important_observations || [],
    possible_uses: record.possible_uses || [],
    safety_or_care: record.safety_or_care || '',
    suggested_follow_ups: record.suggested_follow_ups || [],
    follow_ups: record.follow_ups || [],
    saved: Boolean(record.is_saved),
    fromBackend: true,
  };
}

function normalizeBackendMessage(m) {
  return {
    id: `msg-db-${m.id}`,
    backendId: m.id,
    role: m.role,
    text: m.content,
    language: m.language || 'auto',
    timestamp: formatTimestamp(m.created_at),
    saved: Boolean(m.is_saved),
    fromBackend: true,
  };
}

function normalizeBackendConversation(record) {
  return {
    id: `chat-db-${record.id}`,
    backendId: record.id,
    title: record.title,
    language: record.language || 'auto',
    updatedAt: formatTimestamp(record.updated_at),
    preview: record.preview || 'Ask anything to start this thread.',
    messages: (record.messages || []).map(normalizeBackendMessage),
    fromBackend: true,
  };
}

function normalizeBackendDocument(record) {
  return {
    id: `doc-db-${record.id}`,
    backendId: record.id,
    title: record.file_name,
    fileType: `${String(record.file_type || 'doc').toUpperCase()} • ${formatFileSize(record.file_size_bytes)}`,
    rawType: record.file_type,
    language: record.language || 'en',
    updatedAt: formatTimestamp(record.created_at),
    summary: record.short_summary,
    detailedSummary: record.detailed_summary,
    extractedTextPreview: record.extracted_text_preview || '',
    chunkCount: record.chunk_count || 0,
    keyPoints: record.key_points || [],
    importantNamesAndDates: record.important_names_and_dates || [],
    suggestedQuestions: record.suggested_questions || [],
    qaHistory: record.qa_history || [],
    qaSample: {
      question: record.suggested_questions?.[0] || 'What is the main takeaway?',
      answer: record.short_summary,
    },
    saved: Boolean(record.is_saved),
    fromBackend: true,
  };
}

function normalizeBackendMemory(item) {
  return {
    id: `mem-db-${item.id}`,
    backendId: item.id,
    title: item.title,
    content: item.content,
    category: item.category || 'Note',
    source: item.source || 'User Note',
    isMemoryActive: Boolean(item.is_memory_active),
    sourceKey: item.source_key || null,
    timestamp: formatTimestamp(item.updated_at || item.created_at),
    fromBackend: true,
  };
}

export function AppStateProvider({ children }) {
  const [phase, setPhase] = useState('splash'); // 'splash' | 'onboarding' | 'main'
  const [activeTab, setActiveTab] = useState('Home');
  const [subScreen, setSubScreen] = useState(null);

  const [apiUrl, setApiUrl] = useState(getDefaultApiUrl);
  const [backendStatus, setBackendStatus] = useState('checking'); // 'checking' | 'connected' | 'offline'
  const [backendHealth, setBackendHealth] = useState(null);
  const [backendError, setBackendError] = useState('');

  const [scans, setScans] = useState(INITIAL_SCANS);
  const [conversations, setConversations] = useState(INITIAL_CONVERSATIONS);
  const [activeConversationId, setActiveConversationId] = useState(
    INITIAL_CONVERSATIONS[0].id
  );
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState('');
  const [failedChatAction, setFailedChatAction] = useState(null);

  const [documents, setDocuments] = useState(INITIAL_DOCUMENTS);
  const [savedItems, setSavedItems] = useState(INITIAL_SAVED_ITEMS);

  const [preferences, setPreferences] = useState({
    displayName: 'Yogesh',
    memoryEnabled: true,
    autoSaveScans: false,
    voiceAutoListen: false,
    compactCards: false,
  });

  const [toastMessage, setToastMessage] = useState('');
  const toastTimerRef = useRef(null);

  const showToast = useCallback((msg) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToastMessage(msg);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage('');
    }, 2400);
  }, []);

  const syncScansFromBackend = useCallback(
    async (targetUrl = apiUrl) => {
      try {
        const dbScans = await fetchVisionScans({ baseUrl: targetUrl });
        if (dbScans.length > 0) {
          const normalized = dbScans.map(normalizeBackendScan);
          setScans((prev) => {
            const localDemo = prev.filter((item) => !item.fromBackend);
            return [...normalized, ...localDemo];
          });
        }
        return dbScans;
      } catch {
        return null;
      }
    },
    [apiUrl]
  );

  const syncChatsFromBackend = useCallback(
    async (targetUrl = apiUrl) => {
      try {
        const dbChats = await fetchConversations({ baseUrl: targetUrl });
        if (dbChats.length > 0) {
          const normalized = dbChats.map(normalizeBackendConversation);
          setConversations((prev) => {
            const localDemo = prev.filter((item) => !item.fromBackend);
            return [...normalized, ...localDemo];
          });
          setActiveConversationId((curr) =>
            curr && (normalized.some((c) => c.id === curr) || curr.startsWith('conv-'))
              ? normalized[0].id
              : curr
          );
        }
        return dbChats;
      } catch {
        return null;
      }
    },
    [apiUrl]
  );

  const syncDocumentsFromBackend = useCallback(
    async (targetUrl = apiUrl) => {
      try {
        const dbDocs = await fetchDocuments({ baseUrl: targetUrl });
        if (dbDocs.length > 0) {
          const normalized = dbDocs.map(normalizeBackendDocument);
          setDocuments((prev) => {
            const localDemo = prev.filter((item) => !item.fromBackend);
            return [...normalized, ...localDemo];
          });
        }
        return dbDocs;
      } catch {
        return null;
      }
    },
    [apiUrl]
  );

  const syncMemoryAndPrefsFromBackend = useCallback(
    async (targetUrl = apiUrl) => {
      try {
        const [items, prefs] = await Promise.all([
          fetchMemoryItems({ baseUrl: targetUrl }),
          fetchUserPreferences({ baseUrl: targetUrl }),
        ]);
        if (items.length > 0) {
          const normalized = items.map(normalizeBackendMemory);
          setSavedItems((prev) => {
            const localDemo = prev.filter((item) => !item.fromBackend);
            return [...normalized, ...localDemo];
          });
        }
        if (prefs) {
          setPreferences((prev) => ({
            ...prev,
            displayName: prefs.display_name ?? prev.displayName,
            memoryEnabled:
              prefs.memory_enabled !== undefined
                ? Boolean(prefs.memory_enabled)
                : prev.memoryEnabled,
            autoSaveScans:
              prefs.auto_save_scans !== undefined
                ? Boolean(prefs.auto_save_scans)
                : prev.autoSaveScans,
            voiceAutoListen:
              prefs.voice_auto_listen !== undefined
                ? Boolean(prefs.voice_auto_listen)
                : prev.voiceAutoListen,
            compactCards:
              prefs.compact_cards !== undefined
                ? Boolean(prefs.compact_cards)
                : prev.compactCards,
          }));
        }
      } catch {
        // Offline fallback gracefully preserves local state
      }
    },
    [apiUrl]
  );

  const refreshBackendHealth = useCallback(
    async (targetUrl = apiUrl) => {
      const cleaned = (targetUrl || '').trim();
      if (!cleaned) {
        setBackendHealth(null);
        setBackendError(
          'Production backend URL not configured. Set your deployed HTTPS URL in Profile or EXPO_PUBLIC_API_URL.'
        );
        setBackendStatus('offline');
        return null;
      }

      setBackendStatus('checking');
      setBackendError('');
      try {
        const data = await fetchBackendHealth(cleaned);
        setBackendHealth(data);
        setBackendStatus('connected');
        syncScansFromBackend(cleaned);
        syncChatsFromBackend(cleaned);
        syncDocumentsFromBackend(cleaned);
        syncMemoryAndPrefsFromBackend(cleaned);
        return data;
      } catch (err) {
        setBackendHealth(null);
        setBackendError(err?.message || 'Backend unreachable');
        setBackendStatus('offline');
        return null;
      }
    },
    [
      apiUrl,
      syncScansFromBackend,
      syncChatsFromBackend,
      syncDocumentsFromBackend,
      syncMemoryAndPrefsFromBackend,
    ]
  );

  useEffect(() => {
    refreshBackendHealth(apiUrl);
  }, []);

  const navigateTab = useCallback((tab) => {
    setSubScreen(null);
    setActiveTab(tab);
  }, []);

  const openScreen = useCallback((name, params = {}) => {
    setSubScreen({ name, params });
  }, []);

  const goBack = useCallback(() => {
    if (subScreen) {
      setSubScreen(null);
      return true;
    }
    if (phase === 'main' && activeTab !== 'Home') {
      setActiveTab('Home');
      return true;
    }
    return false;
  }, [subScreen, phase, activeTab]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      goBack
    );
    return () => subscription.remove();
  }, [goBack]);

  const saveCustomItem = useCallback(
    async ({
      title,
      content,
      category = 'Assistant',
      source = 'MIRROR AI',
      isMemoryActive = true,
      scanRefId,
      msgRefId,
      docRefId,
    }) => {
      const sourceKey = scanRefId || msgRefId || docRefId || null;

      try {
        const created = await createMemoryItem({
          baseUrl: apiUrl,
          title,
          content,
          category,
          source,
          isMemoryActive,
          sourceKey,
        });
        const normalized = normalizeBackendMemory(created);
        setSavedItems((prev) => [
          normalized,
          ...prev.filter((i) => i.id !== normalized.id),
        ]);
        showToast('Saved to Vault');
        return normalized;
      } catch {
        const id = `saved-${Date.now()}`;
        const localItem = {
          id,
          scanRefId,
          msgRefId,
          docRefId,
          sourceKey,
          title,
          content,
          category,
          source,
          isMemoryActive,
          timestamp: 'Just now',
          fromBackend: false,
        };
        setSavedItems((prev) => {
          if (sourceKey && prev.some((i) => i.sourceKey === sourceKey || i.scanRefId === scanRefId || i.msgRefId === msgRefId || i.docRefId === docRefId)) {
            return prev;
          }
          return [localItem, ...prev];
        });
        showToast('Saved to Vault');
        return localItem;
      }
    },
    [apiUrl, showToast]
  );

  const editSavedItem = useCallback(
    async (id, { title, content, isMemoryActive }) => {
      const existing = savedItems.find((i) => i.id === id);
      if (!existing) return;

      if (existing.fromBackend && existing.backendId) {
        try {
          const updated = await updateMemoryItem({
            baseUrl: apiUrl,
            itemId: existing.backendId,
            title,
            content,
            isMemoryActive,
          });
          const normalized = normalizeBackendMemory(updated);
          setSavedItems((prev) =>
            prev.map((item) => (item.id === id ? normalized : item))
          );
          showToast('Saved item updated');
          return;
        } catch (err) {
          showToast(err?.message || 'Could not update saved item');
          return;
        }
      }

      setSavedItems((prev) =>
        prev.map((item) =>
          item.id !== id
            ? item
            : {
                ...item,
                title: title ?? item.title,
                content: content ?? item.content,
                isMemoryActive: isMemoryActive ?? item.isMemoryActive,
                timestamp: 'Updated',
              }
        )
      );
      showToast('Saved item updated');
    },
    [savedItems, apiUrl, showToast]
  );

  const removeSavedItem = useCallback(
    async (id) => {
      const existing = savedItems.find((i) => i.id === id);
      if (existing?.fromBackend && existing.backendId) {
        try {
          await deleteMemoryItem({
            baseUrl: apiUrl,
            itemId: existing.backendId,
          });
        } catch (err) {
          showToast(err?.message || 'Could not remove saved item');
          return;
        }
      }
      setSavedItems((prev) => prev.filter((item) => item.id !== id));
      showToast('Removed from Saved Items');
    },
    [savedItems, apiUrl, showToast]
  );

  const registerBackendScan = useCallback((backendRecord) => {
    const normalized = normalizeBackendScan(backendRecord);
    setScans((prev) => [
      normalized,
      ...prev.filter((s) => s.id !== normalized.id),
    ]);
    return normalized;
  }, []);

  const appendScanFollowUp = useCallback((backendScanId, followup) => {
    const targetId = `db-${backendScanId}`;
    setScans((prev) =>
      prev.map((scan) => {
        if (scan.id !== targetId) return scan;
        return {
          ...scan,
          follow_ups: [...(scan.follow_ups || []), followup],
        };
      })
    );
  }, []);

  const toggleSaveScan = useCallback(
    async (scanId) => {
      const existing = scans.find((s) => s.id === scanId);
      if (!existing) return;

      if (existing.fromBackend && existing.backendId) {
        try {
          const updated = await toggleVisionScanSave({
            baseUrl: apiUrl,
            scanId: existing.backendId,
            isSaved: !existing.saved,
          });
          const normalized = normalizeBackendScan(updated);
          setScans((prev) =>
            prev.map((s) => (s.id === scanId ? normalized : s))
          );
          if (normalized.saved) {
            saveCustomItem({
              scanRefId: scanId,
              title: normalized.title,
              content: normalized.summary,
              category: 'Vision',
              source: `Vision • ${normalized.mode}`,
            });
          } else {
            setSavedItems((prev) =>
              prev.filter((item) => item.scanRefId !== scanId)
            );
            showToast('Removed from Saved Scans');
          }
          return normalized.saved;
        } catch (err) {
          showToast(err?.message || 'Could not update saved state');
          return existing.saved;
        }
      }

      const nextSaved = !existing.saved;
      setScans((prev) =>
        prev.map((scan) =>
          scan.id === scanId ? { ...scan, saved: nextSaved } : scan
        )
      );
      if (nextSaved) {
        saveCustomItem({
          scanRefId: scanId,
          title: existing.title,
          content: existing.summary,
          category: 'Vision',
          source: `Scan • ${existing.category}`,
        });
      } else {
        setSavedItems((prev) =>
          prev.filter((item) => item.scanRefId !== scanId)
        );
        showToast('Removed bookmark');
      }
      return nextSaved;
    },
    [scans, apiUrl, saveCustomItem, showToast]
  );

  const deleteScan = useCallback(
    async (scanId) => {
      const existing = scans.find((s) => s.id === scanId);
      if (existing?.fromBackend && existing.backendId) {
        try {
          await deleteVisionScan({
            baseUrl: apiUrl,
            scanId: existing.backendId,
          });
        } catch (err) {
          showToast(err?.message || 'Could not delete scan');
          return;
        }
      }
      setScans((prev) => prev.filter((item) => item.id !== scanId));
      setSavedItems((prev) => prev.filter((item) => item.scanRefId !== scanId));
      showToast('Scan removed from history');
    },
    [scans, apiUrl, showToast]
  );

  // Create a new empty conversation in SQLite (no Gemini call)
  const createNewChatThread = useCallback(
    async (title = 'New Conversation', language = 'auto') => {
      setChatError('');
      setFailedChatAction(null);
      try {
        const created = await createConversation({
          baseUrl: apiUrl,
          title,
          language,
        });
        const normalized = normalizeBackendConversation(created);
        setConversations((prev) => [normalized, ...prev]);
        setActiveConversationId(normalized.id);
        return normalized;
      } catch {
        const localConv = {
          id: `conv-${Date.now()}`,
          title,
          language,
          updatedAt: 'Just now',
          preview: 'Ask anything to start this thread.',
          messages: [],
          fromBackend: false,
        };
        setConversations((prev) => [localConv, ...prev]);
        setActiveConversationId(localConv.id);
        return localConv;
      }
    },
    [apiUrl]
  );

  const openConversation = useCallback((convId) => {
    setChatError('');
    setFailedChatAction(null);
    setActiveConversationId(convId);
    setSubScreen(null);
    setActiveTab('Assistant');
  }, []);

  const renameChatThread = useCallback(
    async (convId, newTitle) => {
      const cleanTitle = newTitle.trim();
      if (!cleanTitle) {
        showToast('Title cannot be empty');
        return;
      }
      const target = conversations.find((c) => c.id === convId);
      if (!target) return;

      if (target.fromBackend && target.backendId) {
        try {
          const updated = await renameConversation({
            baseUrl: apiUrl,
            conversationId: target.backendId,
            title: cleanTitle,
          });
          const normalized = normalizeBackendConversation(updated);
          setConversations((prev) =>
            prev.map((c) => (c.id === convId ? normalized : c))
          );
          showToast('Conversation renamed');
          return;
        } catch (err) {
          showToast(err?.message || 'Rename failed');
          return;
        }
      }

      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, title: cleanTitle } : c))
      );
      showToast('Conversation renamed');
    },
    [conversations, apiUrl, showToast]
  );

  const deleteChatThread = useCallback(
    async (convId) => {
      const target = conversations.find((c) => c.id === convId);
      if (!target) return;

      if (target.fromBackend && target.backendId) {
        try {
          await deleteConversation({
            baseUrl: apiUrl,
            conversationId: target.backendId,
          });
        } catch (err) {
          showToast(err?.message || 'Delete failed');
          return;
        }
      }

      setConversations((prev) => {
        const remaining = prev.filter((c) => c.id !== convId);
        if (activeConversationId === convId) {
          setActiveConversationId(remaining[0]?.id || null);
        }
        return remaining;
      });
      showToast('Conversation deleted');
    },
    [conversations, activeConversationId, apiUrl, showToast]
  );

  const sendMessageInChat = useCallback(
    async ({ convId = activeConversationId, text, language = 'auto' }) => {
      const trimmed = (text || '').trim();
      if (!trimmed || chatSending) return false;

      setChatSending(true);
      setChatError('');
      setFailedChatAction(null);

      try {
        let targetConv = conversations.find((c) => c.id === convId);
        let backendConvId = targetConv?.backendId;

        if (!backendConvId) {
          const created = await createConversation({
            baseUrl: apiUrl,
            title: trimmed.slice(0, 48),
            language,
          });
          const normalizedNew = normalizeBackendConversation(created);
          backendConvId = normalizedNew.backendId;
          setConversations((prev) => [
            normalizedNew,
            ...prev.filter((c) => c.id !== convId),
          ]);
          setActiveConversationId(normalizedNew.id);
        }

        const result = await sendChatMessage({
          baseUrl: apiUrl,
          conversationId: backendConvId,
          content: trimmed,
          language,
        });

        const updatedConv = normalizeBackendConversation(result.conversation);
        setConversations((prev) => [
          updatedConv,
          ...prev.filter((c) => c.id !== updatedConv.id && c.id !== convId),
        ]);
        setActiveConversationId(updatedConv.id);
        return true;
      } catch (err) {
        const msg = err?.message || 'Could not reach AI Chat backend.';
        setChatError(msg);
        setFailedChatAction({ type: 'send', convId, text: trimmed, language });
        return false;
      } finally {
        setChatSending(false);
      }
    },
    [activeConversationId, chatSending, conversations, apiUrl]
  );

  const regenerateAssistantMessage = useCallback(
    async (convId, messageId, language) => {
      if (chatSending) return;
      const targetConv = conversations.find((c) => c.id === convId);
      const targetMsg = targetConv?.messages.find((m) => m.id === messageId);

      if (!targetConv?.backendId || !targetMsg?.backendId) {
        showToast('Regenerate is available for live backend conversations');
        return;
      }

      setChatSending(true);
      setChatError('');
      setFailedChatAction(null);

      try {
        const result = await regenerateChatMessage({
          baseUrl: apiUrl,
          conversationId: targetConv.backendId,
          messageId: targetMsg.backendId,
          language,
        });
        const updatedConv = normalizeBackendConversation(result.conversation);
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? updatedConv : c))
        );
        showToast('Response regenerated');
      } catch (err) {
        const msg = err?.message || 'Regeneration failed.';
        setChatError(msg);
        setFailedChatAction({
          type: 'regenerate',
          convId,
          messageId,
          language,
        });
      } finally {
        setChatSending(false);
      }
    },
    [chatSending, conversations, apiUrl, showToast]
  );

  const retryLastChatAction = useCallback(async () => {
    if (!failedChatAction || chatSending) return;
    if (failedChatAction.type === 'send') {
      await sendMessageInChat({
        convId: failedChatAction.convId,
        text: failedChatAction.text,
        language: failedChatAction.language,
      });
    } else if (failedChatAction.type === 'regenerate') {
      await regenerateAssistantMessage(
        failedChatAction.convId,
        failedChatAction.messageId,
        failedChatAction.language
      );
    }
  }, [failedChatAction, chatSending, sendMessageInChat, regenerateAssistantMessage]);

  const startNewChat = useCallback(
    async (initialPrompt = '') => {
      setSubScreen(null);
      setActiveTab('Assistant');
      const created = await createNewChatThread(
        initialPrompt.trim() ? initialPrompt.trim().slice(0, 48) : 'New Conversation',
        'auto'
      );
      if (initialPrompt.trim()) {
        await sendMessageInChat({
          convId: created.id,
          text: initialPrompt.trim(),
          language: 'auto',
        });
      }
    },
    [createNewChatThread, sendMessageInChat]
  );

  const toggleSaveMessage = useCallback(
    async (convId, messageId) => {
      const conv = conversations.find((c) => c.id === convId);
      const msg = conv?.messages.find((m) => m.id === messageId);
      if (!msg) return;

      if (msg.fromBackend && msg.backendId) {
        try {
          const updated = await toggleChatMessageSave({
            baseUrl: apiUrl,
            messageId: msg.backendId,
            isSaved: !msg.saved,
          });
          const nextSaved = Boolean(updated.is_saved);
          setConversations((prev) =>
            prev.map((c) =>
              c.id !== convId
                ? c
                : {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === messageId ? { ...m, saved: nextSaved } : m
                    ),
                  }
            )
          );
          if (nextSaved) {
            saveCustomItem({
              msgRefId: messageId,
              title: conv.title || 'AI Chat Insight',
              content: msg.text,
              category: 'Assistant',
              source: 'AI Chat (SQLite)',
            });
          } else {
            setSavedItems((prev) =>
              prev.filter((item) => item.msgRefId !== messageId)
            );
            showToast('Removed from Saved Items');
          }
          return;
        } catch (err) {
          showToast(err?.message || 'Could not update saved state');
          return;
        }
      }

      const nextSaved = !msg.saved;
      setConversations((prev) =>
        prev.map((c) =>
          c.id !== convId
            ? c
            : {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === messageId ? { ...m, saved: nextSaved } : m
                ),
              }
        )
      );
      if (nextSaved) {
        saveCustomItem({
          msgRefId: messageId,
          title: conv?.title || 'Assistant Insight',
          content: msg.text,
          category: 'Assistant',
          source: 'AI Chat',
        });
      } else {
        setSavedItems((prev) =>
          prev.filter((item) => item.msgRefId !== messageId)
        );
        showToast('Bookmark removed');
      }
    },
    [conversations, apiUrl, saveCustomItem, showToast]
  );

  const updatePreference = useCallback(
    async (key, value) => {
      setPreferences((prev) => ({ ...prev, [key]: value }));

      const backendKeyMap = {
        displayName: 'display_name',
        memoryEnabled: 'memory_enabled',
        autoSaveScans: 'auto_save_scans',
        voiceAutoListen: 'voice_auto_listen',
        compactCards: 'compact_cards',
      };
      const apiKey = backendKeyMap[key];
      if (apiKey) {
        try {
          await updateUserPreferences({
            baseUrl: apiUrl,
            updates: { [apiKey]: value },
          });
        } catch {
          // Local state stays updated even if backend is offline
        }
      }
      showToast('Preference saved');
    },
    [apiUrl, showToast]
  );

  const clearHistoryWithScope = useCallback(
    async (scope = 'all') => {
      try {
        await clearHistoryScope({ baseUrl: apiUrl, scope });
      } catch {
        // Continue clearing local state when offline
      }

      if (scope === 'scans' || scope === 'all') {
        setScans([]);
      }
      if (scope === 'chats' || scope === 'all') {
        setConversations([]);
        setActiveConversationId(null);
      }
      if (scope === 'documents' || scope === 'all') {
        setDocuments([]);
      }
      if (scope === 'memory' || scope === 'all') {
        setSavedItems([]);
      }
      showToast(
        scope === 'all' ? 'All history cleared' : `Cleared ${scope} history`
      );
    },
    [apiUrl, showToast]
  );

  const registerBackendDocument = useCallback((backendDoc) => {
    const normalized = normalizeBackendDocument(backendDoc);
    setDocuments((prev) => [
      normalized,
      ...prev.filter((d) => d.id !== normalized.id),
    ]);
    return normalized;
  }, []);

  const appendDocumentQa = useCallback((backendDocId, qaItem) => {
    const targetId = `doc-db-${backendDocId}`;
    setDocuments((prev) =>
      prev.map((doc) => {
        if (doc.id !== targetId) return doc;
        return {
          ...doc,
          qaHistory: [...(doc.qaHistory || []), qaItem],
        };
      })
    );
  }, []);

  const toggleSaveDocument = useCallback(
    async (docId) => {
      const existing = documents.find((d) => d.id === docId);
      if (!existing) return;

      if (existing.fromBackend && existing.backendId) {
        try {
          const updated = await toggleDocumentSave({
            baseUrl: apiUrl,
            documentId: existing.backendId,
            isSaved: !existing.saved,
          });
          const normalized = normalizeBackendDocument(updated);
          setDocuments((prev) =>
            prev.map((d) => (d.id === docId ? normalized : d))
          );
          if (normalized.saved) {
            saveCustomItem({
              docRefId: docId,
              title: normalized.title,
              content: normalized.summary,
              category: 'Document',
              source: normalized.fileType,
            });
          } else {
            setSavedItems((prev) =>
              prev.filter((item) => item.docRefId !== docId)
            );
            showToast('Removed from Saved Documents');
          }
          return normalized.saved;
        } catch (err) {
          showToast(err?.message || 'Could not update saved state');
          return existing.saved;
        }
      }

      saveCustomItem({
        docRefId: docId,
        title: existing.title,
        content: existing.summary,
        category: 'Document',
        source: existing.fileType,
      });
      return true;
    },
    [documents, apiUrl, saveCustomItem, showToast]
  );

  const deleteBackendDocument = useCallback(
    async (docId) => {
      const existing = documents.find((d) => d.id === docId);
      if (existing?.fromBackend && existing.backendId) {
        try {
          await deleteDocument({
            baseUrl: apiUrl,
            documentId: existing.backendId,
          });
        } catch (err) {
          showToast(err?.message || 'Could not delete document');
          return false;
        }
      }
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
      setSavedItems((prev) => prev.filter((item) => item.docRefId !== docId));
      showToast('Document removed');
      return true;
    },
    [documents, apiUrl, showToast]
  );

  const resetDemoData = useCallback(() => {
    setScans(INITIAL_SCANS);
    setConversations(INITIAL_CONVERSATIONS);
    setActiveConversationId(INITIAL_CONVERSATIONS[0].id);
    setDocuments(INITIAL_DOCUMENTS);
    setSavedItems(INITIAL_SAVED_ITEMS);
    syncScansFromBackend(apiUrl);
    syncChatsFromBackend(apiUrl);
    syncDocumentsFromBackend(apiUrl);
    showToast('Demo data restored');
  }, [apiUrl, syncScansFromBackend, syncChatsFromBackend, syncDocumentsFromBackend, showToast]);

  const replayOnboarding = useCallback(() => {
    setSubScreen(null);
    setPhase('onboarding');
  }, []);

  const value = {
    phase,
    setPhase,
    activeTab,
    subScreen,
    navigateTab,
    openScreen,
    goBack,
    apiUrl,
    setApiUrl,
    backendStatus,
    backendHealth,
    backendError,
    refreshBackendHealth,
    scans,
    syncScansFromBackend,
    registerBackendScan,
    appendScanFollowUp,
    deleteScan,
    toggleSaveScan,
    conversations,
    activeConversationId,
    chatSending,
    chatError,
    failedChatAction,
    syncChatsFromBackend,
    createNewChatThread,
    renameChatThread,
    deleteChatThread,
    sendMessageInChat,
    regenerateAssistantMessage,
    retryLastChatAction,
    startNewChat,
    openConversation,
    toggleSaveMessage,
    documents,
    syncDocumentsFromBackend,
    registerBackendDocument,
    appendDocumentQa,
    toggleSaveDocument,
    deleteBackendDocument,
    savedItems,
    saveCustomItem,
    editSavedItem,
    removeSavedItem,
    clearHistoryWithScope,
    preferences,
    updatePreference,
    resetDemoData,
    replayOnboarding,
    toastMessage,
    showToast,
  };

  return (
    <AppStateContext.Provider value={value}>
      {children}
    </AppStateContext.Provider>
  );
}

export function useAppState() {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error('useAppState must be used within AppStateProvider');
  }
  return ctx;
}
