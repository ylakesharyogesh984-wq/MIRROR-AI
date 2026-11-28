import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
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
import {
  analyzeDocument,
  askDocumentQuestion,
  formatFileSize,
  pickDocumentForPreview,
  previewLocalDocumentFile,
} from '../services/documentService';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';

const SUB_TABS = ['Summary', 'Key Points', 'Names & Dates', 'Q&A'];
const DOC_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
];

export default function DocumentScreen() {
  const insets = useSafeAreaInsets();
  const {
    goBack,
    apiUrl,
    documents,
    registerBackendDocument,
    appendDocumentQa,
    toggleSaveDocument,
    deleteBackendDocument,
    startNewChat,
    showToast,
  } = useAppState();

  const [selectedDocId, setSelectedDocId] = useState(documents[0]?.id);
  const [activeSubTab, setActiveSubTab] = useState('Summary');
  const [language, setLanguage] = useState('en');

  // Pending document picked from Android picker (not analyzed until user confirms)
  const [pendingDoc, setPendingDoc] = useState(null);
  const [cachedNotice, setCachedNotice] = useState(false);

  const [processingState, setProcessingState] = useState('idle'); // 'idle' | 'loading' | 'error'
  const [processingError, setProcessingError] = useState('');

  const [question, setQuestion] = useState('');
  const [qaLoading, setQaLoading] = useState(false);
  const [qaError, setQaError] = useState('');

  const selectedDoc =
    documents.find((d) => d.id === selectedDocId) || documents[0] || null;

  const handlePickDocument = async () => {
    setProcessingError('');
    try {
      const picked = await pickDocumentForPreview();
      if (!picked) return;
      setPendingDoc(picked);
      setCachedNotice(false);
      setProcessingState('idle');
    } catch (err) {
      setProcessingError(err?.message || 'Unable to select document.');
      setProcessingState('error');
    }
  };

  const handleNativePreview = async () => {
    if (!pendingDoc?.uri) return;
    try {
      await previewLocalDocumentFile(pendingDoc.uri);
    } catch (err) {
      showToast(err?.message || 'Preview unavailable on this device');
    }
  };

  // Cost control: only analyze after user explicitly taps Analyze Document
  const handleConfirmAnalyze = async () => {
    if (!pendingDoc || processingState === 'loading') return;
    setProcessingState('loading');
    setProcessingError('');
    setCachedNotice(false);

    try {
      const result = await analyzeDocument({
        baseUrl: apiUrl,
        pickedDoc: pendingDoc,
        language,
      });
      const normalized = registerBackendDocument(result.document);
      setSelectedDocId(normalized.id);
      setPendingDoc(null);
      setCachedNotice(Boolean(result.cached));
      setActiveSubTab('Summary');
      setProcessingState('idle');
      showToast(
        result.cached ? 'Loaded cached analysis' : 'Document analyzed'
      );
    } catch (err) {
      setProcessingError(
        err?.message || 'Document analysis failed. Check backend connectivity.'
      );
      setProcessingState('error');
    }
  };

  const handleAskDocument = async (presetQuestion) => {
    const q = (presetQuestion ?? question).trim();
    if (!q || !selectedDoc || qaLoading) return;

    if (!selectedDoc.fromBackend || !selectedDoc.backendId) {
      showToast('Select or analyze a document first for live Q&A');
      return;
    }

    setQaLoading(true);
    setQaError('');
    try {
      const created = await askDocumentQuestion({
        baseUrl: apiUrl,
        documentId: selectedDoc.backendId,
        question: q,
        language,
      });
      appendDocumentQa(selectedDoc.backendId, created);
      if (!presetQuestion) setQuestion('');
      setActiveSubTab('Q&A');
    } catch (err) {
      setQaError(err?.message || 'Could not answer document question.');
    } finally {
      setQaLoading(false);
    }
  };

  const handleDeleteCurrentDoc = async () => {
    if (!selectedDoc) return;
    const deleted = await deleteBackendDocument(selectedDoc.id);
    if (deleted) {
      const remaining = documents.filter((d) => d.id !== selectedDoc.id);
      setSelectedDocId(remaining[0]?.id || null);
    }
  };

  return (
    <AmbientBackdrop>
      <View style={{ paddingTop: Math.max(insets.top + 4, 16) }}>
        <ScreenHeader
          eyebrow="DOCUMENT INTELLIGENCE"
          title="Documents"
          subtitle="PDF, TXT & image OCR • Local-first extraction"
          onBack={goBack}
          rightAction={
            <Pressable
              onPress={handlePickDocument}
              style={({ pressed }) => [
                styles.uploadBtn,
                pressed && { opacity: 0.78 },
              ]}
            >
              <Ionicons
                name="folder-open-outline"
                size={15}
                color={COLORS.accentCyan}
              />
              <Text style={styles.uploadText}>Pick File</Text>
            </Pressable>
          }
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
        {/* Pending Selected Document Preview Card (before explicit Analyze) */}
        {pendingDoc ? (
          <GlassCard accent style={styles.pendingCard} contentStyle={styles.pendingInner}>
            <View style={styles.pendingHeader}>
              <View style={styles.typePill}>
                <Text style={styles.typePillText}>
                  {pendingDoc.kind.toUpperCase()}
                </Text>
              </View>
              <Text style={styles.sizeText}>
                {formatFileSize(pendingDoc.sizeBytes)}
              </Text>
            </View>

            <Text style={styles.pendingName}>{pendingDoc.name}</Text>
            <Text style={styles.pendingHint}>
              Ready for review. Analysis runs only when you press Analyze.
            </Text>

            {pendingDoc.kind === 'image' && pendingDoc.uri ? (
              <Image
                source={{ uri: pendingDoc.uri }}
                style={styles.pendingThumb}
                resizeMode="cover"
              />
            ) : null}

            {pendingDoc.previewText ? (
              <View style={styles.textPreviewBox}>
                <Text style={styles.textPreviewContent} numberOfLines={6}>
                  {pendingDoc.previewText}
                </Text>
              </View>
            ) : null}

            {pendingDoc.kind === 'pdf' ? (
              <Pressable
                onPress={handleNativePreview}
                style={({ pressed }) => [
                  styles.nativePreviewBtn,
                  pressed && { opacity: 0.78 },
                ]}
              >
                <Ionicons
                  name="eye-outline"
                  size={15}
                  color={COLORS.warmBronze}
                />
                <Text style={styles.nativePreviewText}>Preview PDF on Device</Text>
              </Pressable>
            ) : null}

            {/* Output Language */}
            <View style={styles.langRow}>
              {DOC_LANGUAGES.map((lang) => {
                const active = language === lang.code;
                return (
                  <Pressable
                    key={lang.code}
                    onPress={() => setLanguage(lang.code)}
                    style={[styles.langChip, active && styles.langChipActive]}
                  >
                    <Text
                      style={[
                        styles.langText,
                        active && styles.langTextActive,
                      ]}
                    >
                      {lang.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.pendingActions}>
              <Pressable
                onPress={() => {
                  setPendingDoc(null);
                  setProcessingState('idle');
                  setProcessingError('');
                }}
                style={styles.cancelBtn}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleConfirmAnalyze}
                disabled={processingState === 'loading'}
                style={({ pressed }) => [
                  styles.analyzeBtn,
                  processingState === 'loading' && { opacity: 0.6 },
                  pressed && { opacity: 0.85 },
                ]}
              >
                {processingState === 'loading' ? (
                  <ActivityIndicator size="small" color={COLORS.bgDeep} />
                ) : (
                  <>
                    <Ionicons name="sparkles" size={15} color={COLORS.bgDeep} />
                    <Text style={styles.analyzeText}>
                      {pendingDoc.kind === 'image'
                        ? 'Run OCR & Analyze'
                        : 'Analyze Document'}
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
          </GlassCard>
        ) : null}

        {/* Loading or Error Banner */}
        {processingState === 'loading' && !pendingDoc ? (
          <StatusStateView
            mode="loading"
            title="Processing Document"
            message="Extracting text and building structured insights..."
          />
        ) : null}

        {processingState === 'error' ? (
          <StatusStateView
            mode="error"
            title="Document Processing Failed"
            message={processingError}
            actionLabel={pendingDoc ? 'Retry Analysis' : 'Pick Another File'}
            onAction={pendingDoc ? handleConfirmAnalyze : handlePickDocument}
          />
        ) : null}

        {/* Saved / Recent Documents Strip */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.docStrip}
        >
          {documents.map((doc) => {
            const active = doc.id === selectedDoc?.id;
            return (
              <GlassCard
                key={doc.id}
                accent={active}
                onPress={() => {
                  setSelectedDocId(doc.id);
                  setCachedNotice(false);
                  setQaError('');
                }}
                style={styles.docTab}
                contentStyle={styles.docTabInner}
              >
                <Ionicons
                  name={
                    doc.rawType === 'image'
                      ? 'image-outline'
                      : 'document-text-outline'
                  }
                  size={18}
                  color={active ? COLORS.accentCyan : COLORS.warmBronze}
                />
                <Text style={styles.docTabTitle} numberOfLines={1}>
                  {doc.title}
                </Text>
                <Text style={styles.docTabMeta} numberOfLines={1}>
                  {doc.fileType}
                </Text>
              </GlassCard>
            );
          })}
        </ScrollView>

        {/* Sub-tabs */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.segmentStrip}
        >
          {SUB_TABS.map((tab) => {
            const active = activeSubTab === tab;
            return (
              <Pressable
                key={tab}
                onPress={() => setActiveSubTab(tab)}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    active && styles.segmentTextActive,
                  ]}
                >
                  {tab}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Document Analysis Card */}
        {!selectedDoc ? (
          <StatusStateView
            mode="empty"
            icon="document-outline"
            title="No Documents Loaded"
            message="Pick a PDF, TXT file, or document image to summarize and ask questions."
            actionLabel="Pick Document"
            onAction={handlePickDocument}
          />
        ) : (
          <GlassCard warm contentStyle={styles.analysisCard}>
            <View style={styles.docMetaBar}>
              <View style={styles.docMetaLeft}>
                <Text style={styles.docName}>{selectedDoc.title}</Text>
                <Text style={styles.docUpdated}>
                  {selectedDoc.fileType} • {selectedDoc.updatedAt}
                  {selectedDoc.chunkCount
                    ? ` • ${selectedDoc.chunkCount} chunks`
                    : ''}
                </Text>
              </View>
              {selectedDoc.fromBackend ? (
                <Pressable onPress={handleDeleteCurrentDoc} hitSlop={8}>
                  <Ionicons
                    name="trash-outline"
                    size={17}
                    color={COLORS.textMuted}
                  />
                </Pressable>
              ) : null}
            </View>

            {cachedNotice ? (
              <View style={styles.cacheBadge}>
                <Ionicons
                  name="flash-outline"
                  size={13}
                  color={COLORS.success}
                />
                <Text style={styles.cacheBadgeText}>
                  Loaded existing SQLite analysis (0 AI tokens used)
                </Text>
              </View>
            ) : null}

            {activeSubTab === 'Summary' ? (
              <View style={styles.summaryStack}>
                <Text style={styles.subHeading}>Short Summary</Text>
                <Text style={styles.bodyText}>{selectedDoc.summary}</Text>

                {selectedDoc.detailedSummary ? (
                  <>
                    <Text style={styles.subHeading}>Detailed Summary</Text>
                    <Text style={styles.bodyText}>
                      {selectedDoc.detailedSummary}
                    </Text>
                  </>
                ) : null}

                {selectedDoc.extractedTextPreview ? (
                  <>
                    <Text style={styles.subHeading}>Extracted Text Preview</Text>
                    <View style={styles.textPreviewBox}>
                      <Text style={styles.textPreviewContent} numberOfLines={5}>
                        {selectedDoc.extractedTextPreview}
                      </Text>
                    </View>
                  </>
                ) : null}
              </View>
            ) : null}

            {activeSubTab === 'Key Points' ? (
              <View style={styles.pointsList}>
                {(selectedDoc.keyPoints || []).map((pt) => (
                  <View key={pt} style={styles.pointRow}>
                    <View style={styles.bullet} />
                    <Text style={styles.pointText}>{pt}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {activeSubTab === 'Names & Dates' ? (
              selectedDoc.importantNamesAndDates?.length > 0 ? (
                <View style={styles.pointsList}>
                  {selectedDoc.importantNamesAndDates.map((item) => (
                    <View key={item} style={styles.pointRow}>
                      <View
                        style={[
                          styles.bullet,
                          { backgroundColor: COLORS.accentCyan },
                        ]}
                      />
                      <Text style={styles.pointText}>{item}</Text>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={styles.bodyText}>
                  No specific names or dates were extracted for this demo item.
                  Analyze a PDF or TXT file to extract structured entities.
                </Text>
              )
            ) : null}

            {activeSubTab === 'Q&A' ? (
              <View style={styles.qaBox}>
                {selectedDoc.suggestedQuestions?.length > 0 ? (
                  <View style={styles.suggestedWrap}>
                    <Text style={styles.subHeading}>Suggested Questions</Text>
                    {selectedDoc.suggestedQuestions.map((sq) => (
                      <Pressable
                        key={sq}
                        onPress={() => handleAskDocument(sq)}
                        disabled={qaLoading}
                        style={({ pressed }) => [
                          styles.suggestedChip,
                          pressed && { opacity: 0.78 },
                        ]}
                      >
                        <Text style={styles.suggestedChipText}>{sq}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}

                {selectedDoc.qaHistory?.length > 0 ? (
                  selectedDoc.qaHistory.map((qa) => (
                    <View key={qa.id} style={styles.qaItem}>
                      <Text style={styles.qaQuestion}>Q: {qa.question}</Text>
                      <MarkdownText content={qa.answer} />
                    </View>
                  ))
                ) : !selectedDoc.fromBackend && selectedDoc.qaSample ? (
                  <View style={styles.qaItem}>
                    <Text style={styles.qaQuestion}>
                      Q: {selectedDoc.qaSample.question}
                    </Text>
                    <Text style={styles.bodyText}>
                      {selectedDoc.qaSample.answer}
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.bodyText}>
                    Ask a question below to query relevant sections of this
                    document.
                  </Text>
                )}

                {qaLoading ? (
                  <View style={styles.qaLoadingRow}>
                    <ActivityIndicator size="small" color={COLORS.accentCyan} />
                    <Text style={styles.qaLoadingText}>
                      Searching relevant chunks...
                    </Text>
                  </View>
                ) : null}

                {qaError ? <Text style={styles.qaErrorText}>{qaError}</Text> : null}
              </View>
            ) : null}

            <View style={styles.cardFooter}>
              <Pressable
                onPress={() => toggleSaveDocument(selectedDoc.id)}
                style={({ pressed }) => [
                  styles.saveBtn,
                  selectedDoc.saved && styles.saveBtnActive,
                  pressed && { opacity: 0.78 },
                ]}
              >
                <Ionicons
                  name={selectedDoc.saved ? 'bookmark' : 'bookmark-outline'}
                  size={15}
                  color={selectedDoc.saved ? COLORS.bgDeep : COLORS.warmBronze}
                />
                <Text
                  style={[
                    styles.saveBtnText,
                    selectedDoc.saved && { color: COLORS.bgDeep },
                  ]}
                >
                  {selectedDoc.saved ? 'Saved' : 'Save Analysis'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() =>
                  startNewChat(
                    `Review ${selectedDoc.title}: ${selectedDoc.summary}`
                  )
                }
                style={({ pressed }) => [
                  styles.chatBtn,
                  pressed && { opacity: 0.78 },
                ]}
              >
                <Ionicons
                  name="sparkles-outline"
                  size={15}
                  color={COLORS.accentCyan}
                />
                <Text style={styles.chatBtnText}>Discuss in Chat</Text>
              </Pressable>
            </View>
          </GlassCard>
        )}

        {/* Ask Document Input */}
        <GlassCard style={styles.askCard} contentStyle={styles.askInner}>
          <TextInput
            style={styles.askInput}
            value={question}
            onChangeText={setQuestion}
            onSubmitEditing={() => handleAskDocument()}
            placeholder="Ask a question about this document..."
            placeholderTextColor={COLORS.textMuted}
          />
          <Pressable
            onPress={() => handleAskDocument()}
            disabled={!question.trim() || qaLoading}
            style={({ pressed }) => [
              styles.askSend,
              (!question.trim() || qaLoading) && { opacity: 0.4 },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Ionicons name="arrow-up" size={16} color={COLORS.bgDeep} />
          </Pressable>
        </GlassCard>
      </ScrollView>
    </AmbientBackdrop>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: SPACING.lg,
  },
  uploadBtn: {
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
  uploadText: {
    color: COLORS.accentCyan,
    fontSize: 12.5,
    fontWeight: '700',
  },
  pendingCard: {
    marginBottom: 14,
  },
  pendingInner: {
    padding: 16,
    gap: 10,
  },
  pendingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  typePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentSoft,
  },
  typePillText: {
    color: COLORS.accentCyan,
    fontSize: 11,
    fontWeight: '700',
  },
  sizeText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  pendingName: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  pendingHint: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
  },
  pendingThumb: {
    width: '100%',
    height: 160,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  textPreviewBox: {
    backgroundColor: 'rgba(6, 6, 8, 0.55)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    borderRadius: RADIUS.sm,
    padding: 10,
  },
  textPreviewContent: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  nativePreviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.warmBronzeMuted,
    borderWidth: 1,
    borderColor: 'rgba(196, 154, 108, 0.35)',
  },
  nativePreviewText: {
    color: COLORS.textPrimary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  langRow: {
    flexDirection: 'row',
    gap: 8,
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
    backgroundColor: COLORS.warmBronzeMuted,
    borderColor: 'rgba(196, 154, 108, 0.45)',
  },
  langText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  langTextActive: {
    color: COLORS.textPrimary,
    fontWeight: '700',
  },
  pendingActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    justifyContent: 'center',
  },
  cancelText: {
    color: COLORS.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  analyzeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 11,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentCyan,
  },
  analyzeText: {
    color: COLORS.bgDeep,
    fontSize: 13.5,
    fontWeight: '700',
  },
  docStrip: {
    gap: 10,
    paddingBottom: 14,
  },
  docTab: {
    width: 175,
  },
  docTabInner: {
    padding: 13,
    gap: 5,
  },
  docTabTitle: {
    color: COLORS.textPrimary,
    fontSize: 13.5,
    fontWeight: '700',
    marginTop: 4,
  },
  docTabMeta: {
    color: COLORS.textSecondary,
    fontSize: 11,
  },
  segmentStrip: {
    gap: 8,
    paddingBottom: 14,
  },
  segmentBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  segmentBtnActive: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accentBorder,
  },
  segmentText: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  segmentTextActive: {
    color: COLORS.accentCyan,
    fontWeight: '700',
  },
  analysisCard: {
    padding: 18,
  },
  docMetaBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  docMetaLeft: {
    flex: 1,
  },
  docName: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  docUpdated: {
    color: COLORS.textMuted,
    fontSize: 11.5,
    marginTop: 2,
  },
  cacheBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.successSoft,
    marginBottom: 12,
  },
  cacheBadgeText: {
    color: COLORS.success,
    fontSize: 11.5,
    fontWeight: '600',
  },
  summaryStack: {
    gap: 8,
  },
  subHeading: {
    color: COLORS.warmBronze,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
    marginTop: 4,
  },
  bodyText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    lineHeight: 21,
  },
  pointsList: {
    gap: 10,
  },
  pointRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  bullet: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.warmBronze,
    marginTop: 7,
  },
  pointText: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
  },
  qaBox: {
    gap: 12,
  },
  suggestedWrap: {
    gap: 8,
  },
  suggestedChip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
  },
  suggestedChipText: {
    color: COLORS.accentCyan,
    fontSize: 13,
    fontWeight: '600',
  },
  qaItem: {
    padding: 12,
    borderRadius: RADIUS.md,
    backgroundColor: 'rgba(6, 6, 8, 0.45)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    gap: 6,
  },
  qaQuestion: {
    color: COLORS.textPrimary,
    fontSize: 13.5,
    fontWeight: '700',
  },
  qaLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  qaLoadingText: {
    color: COLORS.accentCyan,
    fontSize: 12.5,
    fontWeight: '600',
  },
  qaErrorText: {
    color: COLORS.danger,
    fontSize: 12.5,
  },
  cardFooter: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },
  saveBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.warmBronzeMuted,
    borderWidth: 1,
    borderColor: 'rgba(196, 154, 108, 0.35)',
  },
  saveBtnActive: {
    backgroundColor: COLORS.warmBronze,
    borderColor: COLORS.warmBronze,
  },
  saveBtnText: {
    color: COLORS.textPrimary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  chatBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
  },
  chatBtnText: {
    color: COLORS.accentCyan,
    fontSize: 12.5,
    fontWeight: '700',
  },
  askCard: {
    marginTop: 14,
    borderRadius: RADIUS.xl,
  },
  askInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 14,
    gap: 10,
  },
  askInput: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 14,
  },
  askSend: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.accentCyan,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
