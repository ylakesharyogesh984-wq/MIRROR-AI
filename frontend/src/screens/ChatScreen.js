import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Clipboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AmbientBackdrop from '../components/AmbientBackdrop';
import GlassCard from '../components/GlassCard';
import MarkdownText from '../components/MarkdownText';
import ScreenHeader from '../components/ScreenHeader';
import StatusStateView from '../components/StatusStateView';
import { useAppState } from '../context/AppStateContext';
import { PROMPT_IDEAS } from '../data/mockData';
import {
  speakResponseText,
  stopSpeakingResponse,
} from '../services/voiceService';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';

const CHAT_LANGUAGES = [
  { code: 'auto', label: 'Auto (EN/HI)' },
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
];

const MAX_INPUT_CHARS = 2000;

export default function ChatScreen() {
  const insets = useSafeAreaInsets();
  const {
    conversations,
    activeConversationId,
    chatSending,
    chatError,
    failedChatAction,
    openConversation,
    createNewChatThread,
    renameChatThread,
    deleteChatThread,
    sendMessageInChat,
    regenerateAssistantMessage,
    retryLastChatAction,
    toggleSaveMessage,
    openScreen,
    showToast,
  } = useAppState();

  const [draft, setDraft] = useState('');
  const [language, setLanguage] = useState('auto');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [renameModalOpen, setRenameModalOpen] = useState(false);
  const [renameInput, setRenameInput] = useState('');
  const [speakingMsgId, setSpeakingMsgId] = useState(null);

  const scrollRef = useRef(null);

  useEffect(() => {
    return () => {
      stopSpeakingResponse();
    };
  }, []);

  const activeConv =
    conversations.find((c) => c.id === activeConversationId) ||
    conversations[0] ||
    null;

  useEffect(() => {
    const t = setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 80);
    return () => clearTimeout(t);
  }, [activeConv?.messages?.length, chatSending]);

  const handleSend = async () => {
    const trimmed = draft.trim();
    if (!trimmed || chatSending) return;
    setDraft('');
    const ok = await sendMessageInChat({
      convId: activeConv?.id,
      text: trimmed,
      language,
    });
    if (!ok) {
      // Preserve draft so the user can edit or press Retry without retyping
      setDraft(trimmed);
    }
  };

  const handleCopyText = async (text) => {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        Clipboard.setString(text);
      }
      showToast('Copied response');
    } catch {
      showToast('Unable to copy text');
    }
  };

  const handleToggleSpeakMessage = async (msg) => {
    if (speakingMsgId === msg.id) {
      await stopSpeakingResponse();
      setSpeakingMsgId(null);
      return;
    }
    const langForSpeech =
      msg.language === 'hi' || language === 'hi' ? 'hi' : 'en';
    await speakResponseText({
      text: msg.text,
      languageCode: langForSpeech,
      onStart: () => setSpeakingMsgId(msg.id),
      onDone: () => setSpeakingMsgId(null),
      onStopped: () => setSpeakingMsgId(null),
      onError: (errMsg) => {
        setSpeakingMsgId(null);
        showToast(errMsg);
      },
    });
  };

  const openRenameDialog = () => {
    if (!activeConv) return;
    setRenameInput(activeConv.title);
    setRenameModalOpen(true);
  };

  const handleConfirmRename = async () => {
    if (!activeConv || !renameInput.trim()) return;
    await renameChatThread(activeConv.id, renameInput);
    setRenameModalOpen(false);
  };

  return (
    <AmbientBackdrop>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={{ paddingTop: Math.max(insets.top + 4, 16) }}>
          <ScreenHeader
            eyebrow="ASSISTANT"
            title="AI Chat"
            subtitle={activeConv?.title || 'Start a new conversation'}
            rightAction={
              <View style={styles.headerTools}>
                <Pressable
                  onPress={() => setHistoryOpen(true)}
                  style={({ pressed }) => [
                    styles.toolBtn,
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Ionicons
                    name="chatbubbles-outline"
                    size={17}
                    color={COLORS.textPrimary}
                  />
                </Pressable>
                <Pressable
                  onPress={() => openScreen('Voice')}
                  style={({ pressed }) => [
                    styles.toolBtnWarm,
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Ionicons
                    name="mic-outline"
                    size={17}
                    color={COLORS.warmBronze}
                  />
                </Pressable>
                <Pressable
                  onPress={() => createNewChatThread('New Conversation', language)}
                  style={({ pressed }) => [
                    styles.newBtn,
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Ionicons name="add" size={16} color={COLORS.accentCyan} />
                  <Text style={styles.newBtnText}>New</Text>
                </Pressable>
              </View>
            }
          />
        </View>

        {/* Thread Controls & Language Bar */}
        <View style={styles.controlsBar}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.langStrip}
          >
            {CHAT_LANGUAGES.map((lang) => {
              const active = language === lang.code;
              return (
                <Pressable
                  key={lang.code}
                  onPress={() => setLanguage(lang.code)}
                  style={[styles.langChip, active && styles.langChipActive]}
                >
                  <Text
                    style={[
                      styles.langChipText,
                      active && styles.langChipTextActive,
                    ]}
                  >
                    {lang.label}
                  </Text>
                </Pressable>
              );
            })}

            {activeConv ? (
              <>
                <Pressable
                  onPress={openRenameDialog}
                  style={({ pressed }) => [
                    styles.metaBtn,
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Ionicons
                    name="pencil-outline"
                    size={13}
                    color={COLORS.textSecondary}
                  />
                  <Text style={styles.metaBtnText}>Rename</Text>
                </Pressable>
                <Pressable
                  onPress={() => deleteChatThread(activeConv.id)}
                  style={({ pressed }) => [
                    styles.metaBtn,
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Ionicons
                    name="trash-outline"
                    size={13}
                    color={COLORS.danger}
                  />
                  <Text style={[styles.metaBtnText, { color: COLORS.danger }]}>
                    Delete
                  </Text>
                </Pressable>
              </>
            ) : null}
          </ScrollView>
        </View>

        {/* Messages Area */}
        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.messagesContainer}
        >
          {!activeConv || activeConv.messages.length === 0 ? (
            <View style={styles.emptyWrap}>
              <StatusStateView
                mode="empty"
                icon="sparkles-outline"
                title="MIRROR AI Assistant"
                message="Ask anything in English, Hindi, or Hinglish. No AI calls are made until you press Send."
              />
              <View style={styles.suggestionList}>
                {PROMPT_IDEAS.slice(0, 3).map((prompt) => (
                  <Pressable
                    key={prompt}
                    onPress={() => setDraft(prompt)}
                    style={({ pressed }) => [
                      styles.suggestionChip,
                      pressed && { opacity: 0.75 },
                    ]}
                  >
                    <Text style={styles.suggestionText}>{prompt}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            activeConv.messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <View
                  key={msg.id}
                  style={[
                    styles.msgRow,
                    isUser ? styles.msgRowUser : styles.msgRowAi,
                  ]}
                >
                  <GlassCard
                    accent={isUser}
                    warm={!isUser}
                    style={[
                      styles.msgBubble,
                      isUser ? styles.userBubble : styles.aiBubble,
                    ]}
                    contentStyle={styles.msgContent}
                  >
                    {isUser ? (
                      <Text selectable style={styles.msgText}>
                        {msg.text}
                      </Text>
                    ) : (
                      <MarkdownText content={msg.text} />
                    )}

                    <View style={styles.msgFooter}>
                      <Text style={styles.msgTime}>{msg.timestamp}</Text>
                      {!isUser ? (
                        <View style={styles.msgActions}>
                          <Pressable
                            onPress={() => handleToggleSpeakMessage(msg)}
                            hitSlop={8}
                          >
                            <Ionicons
                              name={
                                speakingMsgId === msg.id
                                  ? 'stop-circle-outline'
                                  : 'volume-high-outline'
                              }
                              size={15}
                              color={
                                speakingMsgId === msg.id
                                  ? COLORS.danger
                                  : COLORS.textSecondary
                              }
                            />
                          </Pressable>
                          <Pressable
                            onPress={() => handleCopyText(msg.text)}
                            hitSlop={8}
                          >
                            <Ionicons
                              name="copy-outline"
                              size={14}
                              color={COLORS.textSecondary}
                            />
                          </Pressable>
                          <Pressable
                            onPress={() =>
                              toggleSaveMessage(activeConv.id, msg.id)
                            }
                            hitSlop={8}
                          >
                            <Ionicons
                              name={msg.saved ? 'bookmark' : 'bookmark-outline'}
                              size={15}
                              color={
                                msg.saved
                                  ? COLORS.warmBronze
                                  : COLORS.textSecondary
                              }
                            />
                          </Pressable>
                          {msg.fromBackend ? (
                            <Pressable
                              onPress={() =>
                                regenerateAssistantMessage(
                                  activeConv.id,
                                  msg.id,
                                  language
                                )
                              }
                              disabled={chatSending}
                              hitSlop={8}
                            >
                              <Ionicons
                                name="refresh-outline"
                                size={15}
                                color={COLORS.accentCyan}
                              />
                            </Pressable>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  </GlassCard>
                </View>
              );
            })
          )}

          {chatSending ? (
            <View style={styles.typingPill}>
              <ActivityIndicator size="small" color={COLORS.accentCyan} />
              <Text style={styles.typingText}>MIRROR AI is thinking...</Text>
            </View>
          ) : null}

          {chatError ? (
            <StatusStateView
              mode="error"
              title="Message Not Sent"
              message={chatError}
              actionLabel={failedChatAction ? 'Retry' : undefined}
              onAction={failedChatAction ? retryLastChatAction : undefined}
            />
          ) : null}
        </ScrollView>

        {/* Composer */}
        <View
          style={[
            styles.composerDock,
            { paddingBottom: Math.max(insets.bottom + 84, 92) },
          ]}
        >
          <GlassCard style={styles.composerCard} contentStyle={styles.composerInner}>
            <Pressable
              onPress={() => openScreen('Scanner', { initialMode: 'Object' })}
              hitSlop={6}
              style={styles.attachBtn}
            >
              <Ionicons
                name="aperture-outline"
                size={19}
                color={COLORS.textSecondary}
              />
            </Pressable>
            <Pressable
              onPress={() => openScreen('Document')}
              hitSlop={6}
              style={styles.attachBtn}
            >
              <Ionicons
                name="document-text-outline"
                size={19}
                color={COLORS.textSecondary}
              />
            </Pressable>
            <TextInput
              style={styles.input}
              value={draft}
              onChangeText={(t) => setDraft(t.slice(0, MAX_INPUT_CHARS))}
              onSubmitEditing={handleSend}
              placeholder="Ask in English, Hindi, or Hinglish..."
              placeholderTextColor={COLORS.textMuted}
              multiline={false}
            />
            {draft.length > 1600 ? (
              <Text style={styles.charCount}>
                {MAX_INPUT_CHARS - draft.length}
              </Text>
            ) : null}
            <Pressable
              onPress={handleSend}
              disabled={!draft.trim() || chatSending}
              style={({ pressed }) => [
                styles.sendBtn,
                (!draft.trim() || chatSending) && styles.sendBtnDisabled,
                pressed && { opacity: 0.8 },
              ]}
            >
              <Ionicons name="arrow-up" size={16} color={COLORS.bgDeep} />
            </Pressable>
          </GlassCard>
        </View>
      </KeyboardAvoidingView>

      {/* Conversation History Modal */}
      <Modal
        visible={historyOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setHistoryOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <GlassCard style={styles.modalCard} contentStyle={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Chat History</Text>
              <Pressable onPress={() => setHistoryOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={20} color={COLORS.textSecondary} />
              </Pressable>
            </View>

            <ScrollView style={styles.historyList} showsVerticalScrollIndicator={false}>
              {conversations.length === 0 ? (
                <Text style={styles.emptyHistoryText}>
                  No conversations yet. Tap New to start one.
                </Text>
              ) : (
                conversations.map((conv) => {
                  const selected = conv.id === activeConv?.id;
                  return (
                    <Pressable
                      key={conv.id}
                      onPress={() => {
                        openConversation(conv.id);
                        setHistoryOpen(false);
                      }}
                      style={[
                        styles.historyRow,
                        selected && styles.historyRowActive,
                      ]}
                    >
                      <View style={styles.historyRowText}>
                        <Text style={styles.historyTitle} numberOfLines={1}>
                          {conv.title}
                        </Text>
                        <Text style={styles.historyPreview} numberOfLines={1}>
                          {conv.preview}
                        </Text>
                        <Text style={styles.historyMeta}>
                          {conv.messages.length} msgs • {conv.updatedAt}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => deleteChatThread(conv.id)}
                        hitSlop={8}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={16}
                          color={COLORS.textMuted}
                        />
                      </Pressable>
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </GlassCard>
        </View>
      </Modal>

      {/* Rename Conversation Modal */}
      <Modal
        visible={renameModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setRenameModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <GlassCard style={styles.modalCard} contentStyle={styles.modalContent}>
            <Text style={styles.modalTitle}>Rename Conversation</Text>
            <TextInput
              style={styles.renameInput}
              value={renameInput}
              onChangeText={setRenameInput}
              placeholder="Conversation title"
              placeholderTextColor={COLORS.textMuted}
              autoFocus
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setRenameModalOpen(false)}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleConfirmRename}
                style={styles.modalSaveBtn}
              >
                <Text style={styles.modalSaveText}>Save</Text>
              </Pressable>
            </View>
          </GlassCard>
        </View>
      </Modal>
    </AmbientBackdrop>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerTools: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toolBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolBtnWarm: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.warmBronzeMuted,
    borderWidth: 1,
    borderColor: 'rgba(196, 154, 108, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
  },
  newBtnText: {
    color: COLORS.accentCyan,
    fontSize: 12.5,
    fontWeight: '700',
  },
  controlsBar: {
    marginBottom: 8,
  },
  langStrip: {
    paddingHorizontal: SPACING.lg,
    gap: 8,
    alignItems: 'center',
  },
  langChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  langChipActive: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accentBorder,
  },
  langChipText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  langChipTextActive: {
    color: COLORS.accentCyan,
    fontWeight: '700',
  },
  metaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  metaBtnText: {
    color: COLORS.textSecondary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  messagesContainer: {
    paddingHorizontal: SPACING.lg,
    paddingTop: 8,
    paddingBottom: 16,
    gap: 12,
    flexGrow: 1,
  },
  emptyWrap: {
    gap: 12,
  },
  suggestionList: {
    gap: 8,
  },
  suggestionChip: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: RADIUS.md,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  suggestionText: {
    color: COLORS.textSecondary,
    fontSize: 13,
  },
  msgRow: {
    flexDirection: 'row',
  },
  msgRowUser: {
    justifyContent: 'flex-end',
  },
  msgRowAi: {
    justifyContent: 'flex-start',
  },
  msgBubble: {
    maxWidth: '90%',
    borderRadius: RADIUS.lg,
  },
  userBubble: {
    borderBottomRightRadius: 6,
  },
  aiBubble: {
    borderBottomLeftRadius: 6,
  },
  msgContent: {
    paddingHorizontal: 15,
    paddingVertical: 12,
  },
  msgText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    lineHeight: 20,
  },
  msgFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    gap: 16,
  },
  msgTime: {
    color: COLORS.textMuted,
    fontSize: 10.5,
  },
  msgActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  typingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  typingText: {
    color: COLORS.accentCyan,
    fontSize: 12,
    fontWeight: '600',
  },
  composerDock: {
    paddingHorizontal: SPACING.lg,
    paddingTop: 6,
  },
  composerCard: {
    borderRadius: RADIUS.xl,
  },
  composerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    gap: 8,
  },
  attachBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 14.5,
    paddingVertical: 6,
  },
  charCount: {
    color: COLORS.warning,
    fontSize: 11,
    fontWeight: '700',
  },
  sendBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.accentCyan,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.35,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  modalCard: {
    maxHeight: '72%',
  },
  modalContent: {
    padding: 18,
    gap: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    color: COLORS.textPrimary,
    fontSize: 17,
    fontWeight: '700',
  },
  historyList: {
    maxHeight: 340,
  },
  emptyHistoryText: {
    color: COLORS.textSecondary,
    fontSize: 13.5,
    paddingVertical: 16,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: RADIUS.md,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    marginBottom: 8,
  },
  historyRowActive: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accentBorder,
  },
  historyRowText: {
    flex: 1,
    gap: 2,
  },
  historyTitle: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  historyPreview: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },
  historyMeta: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  renameInput: {
    backgroundColor: 'rgba(6, 6, 8, 0.65)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    borderRadius: RADIUS.sm,
    color: COLORS.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  modalCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  modalCancelText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  modalSaveBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentCyan,
  },
  modalSaveText: {
    color: COLORS.bgDeep,
    fontSize: 13,
    fontWeight: '700',
  },
});
