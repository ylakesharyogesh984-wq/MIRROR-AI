import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AmbientBackdrop from '../components/AmbientBackdrop';
import GlassCard from '../components/GlassCard';
import MarkdownText from '../components/MarkdownText';
import ScreenHeader from '../components/ScreenHeader';
import StatusStateView from '../components/StatusStateView';
import { useAppState } from '../context/AppStateContext';
import {
  abortSpeechRecognition,
  attachSpeechListeners,
  inspectDeviceVoiceCapabilities,
  mapSpeechError,
  requestVoicePermissions,
  speakResponseText,
  startSpeechRecognition,
  stopSpeakingResponse,
  stopSpeechRecognition,
} from '../services/voiceService';
import { COLORS, RADIUS, SHADOWS, SPACING } from '../theme/tokens';

const VOICE_LANGUAGES = [
  { code: 'en', label: 'English (US/IN)' },
  { code: 'hi', label: 'हिन्दी (Hindi)' },
];

const SAMPLE_PHRASES = [
  'Summarize what I should focus on today',
  'Explain how MIRROR AI keeps my data private',
  'मुझे आज के कामों के लिए 3 छोटे सुझाव दें',
];

export default function VoiceScreen() {
  const insets = useSafeAreaInsets();
  const {
    goBack,
    conversations,
    activeConversationId,
    chatSending,
    sendMessageInChat,
    saveCustomItem,
    navigateTab,
    showToast,
  } = useAppState();

  const [language, setLanguage] = useState('en');
  const [capabilities, setCapabilities] = useState(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [transcriptDraft, setTranscriptDraft] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const [sendError, setSendError] = useState('');
  const [aiResponse, setAiResponse] = useState('');
  const [permissionDenied, setPermissionDenied] = useState(false);

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const lastSubmittedRef = useRef('');

  // Load device TTS/STT capabilities for selected language without activating microphone
  useEffect(() => {
    let active = true;
    inspectDeviceVoiceCapabilities(language).then((info) => {
      if (active) setCapabilities(info);
    });
    return () => {
      active = false;
    };
  }, [language]);

  // Attach speech recognition events cleanly
  useEffect(() => {
    const detach = attachSpeechListeners({
      onStart: () => {
        setIsRecording(true);
        setVoiceError('');
      },
      onEnd: () => {
        setIsRecording(false);
      },
      onResult: (event) => {
        const text = event?.results?.[0]?.transcript;
        if (typeof text === 'string' && text.trim()) {
          setTranscriptDraft(text);
        }
      },
      onError: (event) => {
        setIsRecording(false);
        const mapped = mapSpeechError(event?.error, event?.message);
        if (mapped) {
          setVoiceError(mapped);
        }
      },
    });

    return () => {
      detach();
      abortSpeechRecognition();
      stopSpeakingResponse();
    };
  }, []);

  // Pulse animation only when recording or speaking
  useEffect(() => {
    if (!isRecording && !isSpeaking) {
      pulseAnim.setValue(1);
      return undefined;
    }

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.14,
          duration: 680,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 680,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [isRecording, isSpeaking, pulseAnim]);

  const handleToggleRecording = async () => {
    setVoiceError('');
    setSendError('');

    if (isRecording) {
      stopSpeechRecognition();
      setIsRecording(false);
      return;
    }

    if (isSpeaking) {
      await stopSpeakingResponse();
      setIsSpeaking(false);
    }

    try {
      const perm = await requestVoicePermissions();
      if (!perm.granted) {
        setPermissionDenied(true);
        setVoiceError(
          'Microphone permission is required for voice input. Tap Enable or type your message below.'
        );
        return;
      }
      setPermissionDenied(false);
      startSpeechRecognition(language);
    } catch (err) {
      setIsRecording(false);
      setVoiceError(
        err?.message || 'Unable to start voice recording on this device.'
      );
    }
  };

  const handleStopRecording = () => {
    stopSpeechRecognition();
    setIsRecording(false);
  };

  const handleSendApprovedText = async () => {
    const cleanText = transcriptDraft.trim();
    if (!cleanText || chatSending) return;

    if (isRecording) {
      stopSpeechRecognition();
      setIsRecording(false);
    }
    if (isSpeaking) {
      await stopSpeakingResponse();
      setIsSpeaking(false);
    }

    // Guard against accidental double-tap sending identical consecutive text while pending
    if (lastSubmittedRef.current === cleanText && chatSending) return;
    lastSubmittedRef.current = cleanText;

    setSendError('');
    const ok = await sendMessageInChat({
      convId: activeConversationId,
      text: cleanText,
      language,
    });

    if (!ok) {
      setSendError(
        'Could not send your message to the AI chat backend. Review your text and tap Retry.'
      );
      return;
    }

    setTranscriptDraft('');
    lastSubmittedRef.current = '';
  };

  // Sync latest assistant reply from active conversation when a voice-submitted message completes
  const activeConv =
    conversations.find((c) => c.id === activeConversationId) ||
    conversations[0];
  const latestAssistantMsg = activeConv?.messages
    ?.slice()
    .reverse()
    .find((m) => m.role === 'assistant');

  const displayReply = aiResponse || latestAssistantMsg?.text || '';

  useEffect(() => {
    if (latestAssistantMsg?.text) {
      setAiResponse(latestAssistantMsg.text);
    }
  }, [latestAssistantMsg?.text]);

  const handlePlaySpeech = async () => {
    if (!displayReply) {
      showToast('Send a message first to play speech');
      return;
    }
    if (isRecording) {
      stopSpeechRecognition();
      setIsRecording(false);
    }
    setVoiceError('');
    await speakResponseText({
      text: displayReply,
      languageCode: language,
      onStart: () => setIsSpeaking(true),
      onDone: () => setIsSpeaking(false),
      onStopped: () => setIsSpeaking(false),
      onError: (msg) => {
        setIsSpeaking(false);
        setVoiceError(msg);
      },
    });
  };

  const handleStopSpeech = async () => {
    await stopSpeakingResponse();
    setIsSpeaking(false);
  };

  const capabilityNotice =
    capabilities?.sttNotice || capabilities?.ttsNotice || '';

  return (
    <AmbientBackdrop>
      <View style={{ paddingTop: Math.max(insets.top + 4, 16) }}>
        <ScreenHeader
          eyebrow="VOICE ASSISTANT"
          title="Speak & Listen"
          subtitle={
            isRecording
              ? 'Recording active • Tap Stop when finished'
              : 'Tap microphone to dictate, review, then send'
          }
          onBack={() => {
            abortSpeechRecognition();
            stopSpeakingResponse();
            goBack();
          }}
        />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom + 28, 36) },
        ]}
      >
        {/* Language Selector */}
        <View style={styles.langRow}>
          {VOICE_LANGUAGES.map((lang) => {
            const active = language === lang.code;
            return (
              <Pressable
                key={lang.code}
                onPress={() => {
                  if (isRecording) handleStopRecording();
                  if (isSpeaking) handleStopSpeech();
                  setLanguage(lang.code);
                }}
                style={[styles.langChip, active && styles.langChipActive]}
              >
                <Ionicons
                  name="language-outline"
                  size={14}
                  color={active ? COLORS.accentCyan : COLORS.textSecondary}
                />
                <Text
                  style={[styles.langText, active && styles.langTextActive]}
                >
                  {lang.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Privacy & Capability Notice */}
        {capabilityNotice ? (
          <GlassCard style={styles.noticeCard} contentStyle={styles.noticeInner}>
            <Ionicons
              name="information-circle-outline"
              size={18}
              color={COLORS.warmBronze}
            />
            <Text style={styles.noticeText}>{capabilityNotice}</Text>
          </GlassCard>
        ) : null}

        {/* Tap-to-Record Orb */}
        <View style={styles.orbSection}>
          <Animated.View
            style={[
              styles.outerRing,
              isRecording && styles.outerRingRecording,
              isSpeaking && styles.outerRingSpeaking,
              { transform: [{ scale: pulseAnim }] },
            ]}
          />
          <Pressable
            onPress={handleToggleRecording}
            style={({ pressed }) => [pressed && { transform: [{ scale: 0.97 }] }]}
          >
            <LinearGradient
              colors={
                isRecording
                  ? [COLORS.danger, '#FB7185']
                  : isSpeaking
                  ? [COLORS.accentCyan, COLORS.accentBlue]
                  : ['rgba(56, 189, 248, 0.25)', 'rgba(196, 154, 108, 0.25)']
              }
              style={[styles.orbCore, SHADOWS.cyanGlow]}
            >
              <Ionicons
                name={
                  isRecording
                    ? 'stop'
                    : isSpeaking
                    ? 'volume-high'
                    : 'mic-outline'
                }
                size={36}
                color={
                  isRecording || isSpeaking ? COLORS.bgDeep : COLORS.textPrimary
                }
              />
            </LinearGradient>
          </Pressable>

          <View style={styles.recordingStatusRow}>
            {isRecording ? <View style={styles.recDot} /> : null}
            <Text style={styles.stateTitle}>
              {isRecording
                ? 'Recording... Tap to Stop'
                : isSpeaking
                ? 'Speaking Response...'
                : 'Tap Microphone to Record'}
            </Text>
          </View>

          {isRecording ? (
            <Pressable
              onPress={handleStopRecording}
              style={({ pressed }) => [
                styles.stopRecBtn,
                pressed && { opacity: 0.8 },
              ]}
            >
              <Ionicons name="stop-circle-outline" size={16} color={COLORS.danger} />
              <Text style={styles.stopRecText}>Stop Recording</Text>
            </Pressable>
          ) : null}
        </View>

        {voiceError ? (
          <StatusStateView
            mode="error"
            title={permissionDenied ? 'Microphone Permission Needed' : 'Voice Notice'}
            message={voiceError}
            actionLabel={permissionDenied ? 'Request Permission' : 'Dismiss'}
            onAction={
              permissionDenied
                ? handleToggleRecording
                : () => setVoiceError('')
            }
          />
        ) : null}

        {/* Review & Edit Recognized Text */}
        <GlassCard accent contentStyle={styles.editorCard}>
          <View style={styles.editorHeader}>
            <Text style={styles.cardEyebrow}>REVIEW & EDIT TRANSCRIPT</Text>
            {transcriptDraft ? (
              <Pressable onPress={() => setTranscriptDraft('')} hitSlop={8}>
                <Text style={styles.clearText}>Clear</Text>
              </Pressable>
            ) : null}
          </View>

          <TextInput
            style={styles.transcriptInput}
            value={transcriptDraft}
            onChangeText={setTranscriptDraft}
            multiline
            placeholder="Recognized speech appears here. Review or edit before sending to AI Chat..."
            placeholderTextColor={COLORS.textMuted}
          />

          <View style={styles.editorFooter}>
            <Text style={styles.privacyHint}>
              No audio is stored • Sent only when you press Send
            </Text>
            <Pressable
              onPress={handleSendApprovedText}
              disabled={!transcriptDraft.trim() || chatSending}
              style={({ pressed }) => [
                styles.sendBtn,
                (!transcriptDraft.trim() || chatSending) && { opacity: 0.4 },
                pressed && { opacity: 0.85 },
              ]}
            >
              {chatSending ? (
                <ActivityIndicator size="small" color={COLORS.bgDeep} />
              ) : (
                <>
                  <Ionicons name="send" size={14} color={COLORS.bgDeep} />
                  <Text style={styles.sendBtnText}>Send to AI</Text>
                </>
              )}
            </Pressable>
          </View>
        </GlassCard>

        {sendError ? (
          <StatusStateView
            mode="error"
            title="Unable to Reach AI Chat"
            message={sendError}
            actionLabel="Retry Send"
            onAction={handleSendApprovedText}
          />
        ) : null}

        {/* AI Response + Read Aloud Controls */}
        <GlassCard warm contentStyle={styles.replyCard}>
          <View style={styles.replyHeader}>
            <Text style={styles.cardEyebrowWarm}>AI RESPONSE</Text>
            <View style={styles.ttsControls}>
              {isSpeaking ? (
                <Pressable
                  onPress={handleStopSpeech}
                  style={({ pressed }) => [
                    styles.ttsStopBtn,
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Ionicons name="stop" size={14} color={COLORS.danger} />
                  <Text style={styles.ttsStopText}>Stop</Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={handlePlaySpeech}
                  disabled={!displayReply}
                  style={({ pressed }) => [
                    styles.ttsPlayBtn,
                    !displayReply && { opacity: 0.4 },
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Ionicons
                    name="volume-high-outline"
                    size={15}
                    color={COLORS.bgDeep}
                  />
                  <Text style={styles.ttsPlayText}>Play Speech</Text>
                </Pressable>
              )}
            </View>
          </View>

          {displayReply ? (
            <MarkdownText content={displayReply} />
          ) : (
            <Text style={styles.emptyReply}>
              Your AI reply will appear here after you approve and send your text.
            </Text>
          )}

          {displayReply ? (
            <View style={styles.actionsRow}>
              <Pressable
                onPress={() =>
                  saveCustomItem({
                    title: 'Voice Assistant Note',
                    content: displayReply,
                    category: 'Assistant',
                    source: 'Voice Assistant',
                  })
                }
                style={({ pressed }) => [
                  styles.actionPill,
                  pressed && { opacity: 0.78 },
                ]}
              >
                <Ionicons
                  name="bookmark-outline"
                  size={14}
                  color={COLORS.warmBronze}
                />
                <Text style={styles.actionPillText}>Save Note</Text>
              </Pressable>

              <Pressable
                onPress={() => navigateTab('Assistant')}
                style={({ pressed }) => [
                  styles.actionPillCyan,
                  pressed && { opacity: 0.78 },
                ]}
              >
                <Ionicons
                  name="chatbubble-outline"
                  size={14}
                  color={COLORS.accentCyan}
                />
                <Text style={styles.actionPillCyanText}>Open in Chat</Text>
              </Pressable>
            </View>
          ) : null}
        </GlassCard>

        {/* Draft Starters (populate editor, do NOT auto-send) */}
        <Text style={styles.sectionTitle}>Quick Draft Starters</Text>
        <View style={styles.presetsList}>
          {SAMPLE_PHRASES.map((phrase) => (
            <GlassCard
              key={phrase}
              onPress={() => setTranscriptDraft(phrase)}
              contentStyle={styles.presetInner}
            >
              <Ionicons
                name="create-outline"
                size={18}
                color={COLORS.accentCyan}
              />
              <Text style={styles.presetText}>{phrase}</Text>
            </GlassCard>
          ))}
        </View>
      </ScrollView>
    </AmbientBackdrop>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: SPACING.lg,
  },
  langRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
    marginBottom: 12,
  },
  langChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  langChipActive: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accentBorder,
  },
  langText: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  langTextActive: {
    color: COLORS.accentCyan,
    fontWeight: '700',
  },
  noticeCard: {
    marginBottom: 8,
  },
  noticeInner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
  },
  noticeText: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  orbSection: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 22,
  },
  outerRing: {
    position: 'absolute',
    top: 8,
    width: 136,
    height: 136,
    borderRadius: 68,
    borderWidth: 1,
    borderColor: 'rgba(196, 154, 108, 0.28)',
    backgroundColor: 'rgba(196, 154, 108, 0.06)',
  },
  outerRingRecording: {
    borderColor: 'rgba(248, 113, 113, 0.55)',
    backgroundColor: 'rgba(248, 113, 113, 0.14)',
  },
  outerRingSpeaking: {
    borderColor: COLORS.accentBorder,
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
  },
  orbCore: {
    width: 102,
    height: 102,
    borderRadius: 51,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordingStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 18,
  },
  recDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.danger,
  },
  stateTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  stopRecBtn: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.4)',
  },
  stopRecText: {
    color: COLORS.danger,
    fontSize: 12.5,
    fontWeight: '700',
  },
  editorCard: {
    padding: 16,
    marginTop: 6,
    marginBottom: 14,
  },
  editorHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  cardEyebrow: {
    color: COLORS.accentCyan,
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.1,
  },
  cardEyebrowWarm: {
    color: COLORS.warmBronze,
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.1,
  },
  clearText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  transcriptInput: {
    minHeight: 74,
    backgroundColor: 'rgba(6, 6, 8, 0.55)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    borderRadius: RADIUS.md,
    padding: 12,
    color: COLORS.textPrimary,
    fontSize: 14,
    lineHeight: 20,
    textAlignVertical: 'top',
  },
  editorFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 12,
  },
  privacyHint: {
    flex: 1,
    color: COLORS.textMuted,
    fontSize: 11,
  },
  sendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentCyan,
  },
  sendBtnText: {
    color: COLORS.bgDeep,
    fontSize: 13,
    fontWeight: '700',
  },
  replyCard: {
    padding: 16,
    marginBottom: 18,
  },
  replyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  ttsControls: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  ttsPlayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.warmBronze,
  },
  ttsPlayText: {
    color: COLORS.bgDeep,
    fontSize: 12,
    fontWeight: '700',
  },
  ttsStopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.45)',
  },
  ttsStopText: {
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: '700',
  },
  emptyReply: {
    color: COLORS.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.warmBronzeMuted,
    borderWidth: 1,
    borderColor: 'rgba(196, 154, 108, 0.35)',
  },
  actionPillText: {
    color: COLORS.textPrimary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  actionPillCyan: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
  },
  actionPillCyanText: {
    color: COLORS.accentCyan,
    fontSize: 12.5,
    fontWeight: '700',
  },
  sectionTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 10,
  },
  presetsList: {
    gap: 10,
  },
  presetInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
  presetText: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 13.5,
    fontWeight: '500',
  },
});
