import { useRef, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AmbientBackdrop from '../components/AmbientBackdrop';
import GlassCard from '../components/GlassCard';
import ScreenHeader from '../components/ScreenHeader';
import StatusStateView from '../components/StatusStateView';
import { useAppState } from '../context/AppStateContext';
import {
  analyzeVisionImage,
  askVisionFollowUp,
  prepareImageForUpload,
} from '../services/visionService';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';

const MODES = ['Object', 'Text', 'Scene', 'Code'];
const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी (Hindi)' },
];

export default function ScannerScreen({ initialMode = 'Object' }) {
  const insets = useSafeAreaInsets();
  const {
    goBack,
    apiUrl,
    registerBackendScan,
    appendScanFollowUp,
    toggleSaveScan,
    startNewChat,
    showToast,
  } = useAppState();

  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef(null);

  const [facing, setFacing] = useState('back');
  const [torchOn, setTorchOn] = useState(false);
  const [gridOn, setGridOn] = useState(true);

  const [mode, setMode] = useState(
    MODES.includes(initialMode) ? initialMode : 'Object'
  );
  const [language, setLanguage] = useState('en');
  const [focusPrompt, setFocusPrompt] = useState('');

  const [selectedImage, setSelectedImage] = useState(null); // { uri, width, height, mimeType, fileName }
  const [analysisState, setAnalysisState] = useState('idle'); // 'idle' | 'loading' | 'success' | 'error'
  const [errorMessage, setErrorMessage] = useState('');
  const [scanResult, setScanResult] = useState(null); // normalized scan object
  const [followUps, setFollowUps] = useState([]);
  const [followUpDraft, setFollowUpDraft] = useState('');
  const [followUpLoading, setFollowUpLoading] = useState(false);
  const [followUpError, setFollowUpError] = useState('');

  const handleSelectAsset = async (asset) => {
    try {
      const prepared = await prepareImageForUpload(asset);
      setSelectedImage(prepared);
      setAnalysisState('idle');
      setErrorMessage('');
      setScanResult(null);
      setFollowUps([]);
      setFollowUpError('');
    } catch (err) {
      showToast(err?.message || 'Unable to prepare selected image');
    }
  };

  const handleCapturePhoto = async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.85,
        skipProcessing: false,
      });
      if (photo?.uri) {
        await handleSelectAsset({
          uri: photo.uri,
          width: photo.width,
          height: photo.height,
          mimeType: 'image/jpeg',
        });
      }
    } catch (err) {
      showToast(err?.message || 'Camera capture failed');
    }
  };

  const handlePickFromGallery = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showToast('Gallery permission is required to pick an image');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.9,
      });

      if (!result.canceled && result.assets?.[0]) {
        await handleSelectAsset(result.assets[0]);
      }
    } catch (err) {
      showToast(err?.message || 'Unable to open gallery');
    }
  };

  // Cost control: Gemini is ONLY invoked when the user explicitly presses Analyze.
  const handleAnalyze = async () => {
    if (!selectedImage || analysisState === 'loading') return;

    setAnalysisState('loading');
    setErrorMessage('');

    try {
      const backendRecord = await analyzeVisionImage({
        baseUrl: apiUrl,
        image: selectedImage,
        mode,
        language,
        prompt: focusPrompt,
      });
      const normalized = registerBackendScan(backendRecord);
      setScanResult(normalized);
      setFollowUps(normalized.follow_ups || []);
      setAnalysisState('success');
    } catch (err) {
      setErrorMessage(
        err?.message || 'Vision analysis failed. Check backend connectivity.'
      );
      setAnalysisState('error');
    }
  };

  const handleAskFollowUp = async (customQuestion) => {
    const questionText = (customQuestion ?? followUpDraft).trim();
    if (!questionText || !scanResult?.backendId || followUpLoading) return;

    setFollowUpLoading(true);
    setFollowUpError('');

    try {
      const created = await askVisionFollowUp({
        baseUrl: apiUrl,
        scanId: scanResult.backendId,
        question: questionText,
        language,
      });
      setFollowUps((prev) => [...prev, created]);
      appendScanFollowUp(scanResult.backendId, created);
      if (!customQuestion) {
        setFollowUpDraft('');
      }
    } catch (err) {
      setFollowUpError(err?.message || 'Could not answer follow-up question.');
    } finally {
      setFollowUpLoading(false);
    }
  };

  const handleSaveScan = async () => {
    if (!scanResult) return;
    const savedNow = await toggleSaveScan(scanResult.id);
    if (typeof savedNow === 'boolean') {
      setScanResult((prev) => (prev ? { ...prev, saved: savedNow } : prev));
    }
  };

  const handleResetCapture = () => {
    setSelectedImage(null);
    setAnalysisState('idle');
    setErrorMessage('');
    setScanResult(null);
    setFollowUps([]);
    setFollowUpDraft('');
    setFollowUpError('');
  };

  return (
    <AmbientBackdrop>
      <View style={{ paddingTop: Math.max(insets.top + 4, 16) }}>
        <ScreenHeader
          eyebrow="AI VISION"
          title="Visual Scanner"
          subtitle={
            selectedImage
              ? 'Preview ready • Tap Analyze to call Gemini'
              : 'Capture or choose an image'
          }
          onBack={goBack}
          rightAction={
            <View style={styles.topTools}>
              {!selectedImage ? (
                <>
                  <Pressable
                    onPress={() => setTorchOn((v) => !v)}
                    style={[
                      styles.toolCircle,
                      torchOn && styles.toolCircleActive,
                    ]}
                  >
                    <Ionicons
                      name={torchOn ? 'flash' : 'flash-off-outline'}
                      size={17}
                      color={
                        torchOn ? COLORS.accentCyan : COLORS.textSecondary
                      }
                    />
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      setFacing((f) => (f === 'back' ? 'front' : 'back'))
                    }
                    style={styles.toolCircle}
                  >
                    <Ionicons
                      name="camera-reverse-outline"
                      size={17}
                      color={COLORS.textSecondary}
                    />
                  </Pressable>
                </>
              ) : null}
              <Pressable
                onPress={() => setGridOn((v) => !v)}
                style={[styles.toolCircle, gridOn && styles.toolCircleActive]}
              >
                <Ionicons
                  name="grid-outline"
                  size={17}
                  color={gridOn ? COLORS.accentCyan : COLORS.textSecondary}
                />
              </Pressable>
            </View>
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
        {/* Camera Viewfinder OR Selected Image Preview */}
        <GlassCard
          accent
          style={styles.viewfinderCard}
          contentStyle={styles.viewfinderInner}
        >
          <View style={styles.viewfinderCanvas}>
            {selectedImage ? (
              <>
                <Image
                  source={{ uri: selectedImage.uri }}
                  style={styles.previewImage}
                  resizeMode="cover"
                />
                <View style={styles.previewBadge}>
                  <Text style={styles.previewBadgeText}>
                    PREVIEW{selectedImage.width ? ` • ${selectedImage.width}px` : ''}
                  </Text>
                </View>
              </>
            ) : permission?.granted ? (
              <CameraView
                ref={cameraRef}
                style={StyleSheet.absoluteFill}
                facing={facing}
                enableTorch={torchOn}
              />
            ) : (
              <View style={styles.permissionBox}>
                <Ionicons
                  name="camera-outline"
                  size={34}
                  color={COLORS.warmBronze}
                />
                <Text style={styles.permissionTitle}>
                  Camera Permission Needed
                </Text>
                <Text style={styles.permissionDesc}>
                  Allow camera access to capture live scenes, or pick an image
                  directly from your gallery.
                </Text>
                <View style={styles.permissionActions}>
                  <Pressable
                    onPress={requestPermission}
                    style={({ pressed }) => [
                      styles.permPrimaryBtn,
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <Text style={styles.permPrimaryText}>Enable Camera</Text>
                  </Pressable>
                  <Pressable
                    onPress={handlePickFromGallery}
                    style={({ pressed }) => [
                      styles.permSecondaryBtn,
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <Text style={styles.permSecondaryText}>Open Gallery</Text>
                  </Pressable>
                </View>
              </View>
            )}

            {gridOn && !selectedImage && permission?.granted ? (
              <View style={styles.gridOverlay} pointerEvents="none">
                <View style={styles.gridLineV1} />
                <View style={styles.gridLineV2} />
                <View style={styles.gridLineH1} />
                <View style={styles.gridLineH2} />
              </View>
            ) : null}

            <View style={[styles.corner, styles.cornerTL]} pointerEvents="none" />
            <View style={[styles.corner, styles.cornerTR]} pointerEvents="none" />
            <View style={[styles.corner, styles.cornerBL]} pointerEvents="none" />
            <View style={[styles.corner, styles.cornerBR]} pointerEvents="none" />
          </View>
        </GlassCard>

        {/* Capture Controls OR Preview Actions */}
        {!selectedImage ? (
          <View style={styles.captureControls}>
            <Pressable
              onPress={handlePickFromGallery}
              style={({ pressed }) => [
                styles.sideAction,
                pressed && { opacity: 0.72 },
              ]}
            >
              <View style={styles.sideIconCircle}>
                <Ionicons
                  name="images-outline"
                  size={20}
                  color={COLORS.warmBronze}
                />
              </View>
              <Text style={styles.sideLabel}>Gallery</Text>
            </Pressable>

            <Pressable
              onPress={handleCapturePhoto}
              disabled={!permission?.granted}
              style={({ pressed }) => [
                styles.shutterOuter,
                !permission?.granted && { opacity: 0.4 },
                pressed && { transform: [{ scale: 0.95 }] },
              ]}
            >
              <View style={styles.shutterInner}>
                <Ionicons name="camera" size={24} color={COLORS.bgDeep} />
              </View>
            </Pressable>

            <View style={styles.sideAction}>
              <View style={styles.sideIconCircle}>
                <Ionicons
                  name="shield-checkmark-outline"
                  size={20}
                  color={COLORS.accentCyan}
                />
              </View>
              <Text style={styles.sideLabel}>Manual AI</Text>
            </View>
          </View>
        ) : (
          <View style={styles.previewConfigWrap}>
            {/* Mode Chips */}
            <View style={styles.modesRow}>
              {MODES.map((m) => {
                const active = m === mode;
                return (
                  <Pressable
                    key={m}
                    onPress={() => setMode(m)}
                    style={[styles.modeChip, active && styles.modeChipActive]}
                  >
                    <Text
                      style={[styles.modeText, active && styles.modeTextActive]}
                    >
                      {m}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Language Selector (English / Hindi) */}
            <View style={styles.langRow}>
              {LANGUAGES.map((lang) => {
                const active = language === lang.code;
                return (
                  <Pressable
                    key={lang.code}
                    onPress={() => setLanguage(lang.code)}
                    style={[styles.langChip, active && styles.langChipActive]}
                  >
                    <Ionicons
                      name="language-outline"
                      size={14}
                      color={active ? COLORS.warmBronze : COLORS.textSecondary}
                    />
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

            {/* Optional Focus Question */}
            <GlassCard style={styles.promptCard} contentStyle={styles.promptInner}>
              <TextInput
                style={styles.promptInput}
                value={focusPrompt}
                onChangeText={setFocusPrompt}
                placeholder="Optional question about this image..."
                placeholderTextColor={COLORS.textMuted}
              />
            </GlassCard>

            {/* Analyze + Retake/Gallery Actions */}
            <View style={styles.analyzeRow}>
              <Pressable
                onPress={handleResetCapture}
                style={({ pressed }) => [
                  styles.retakeBtn,
                  pressed && { opacity: 0.78 },
                ]}
              >
                <Ionicons
                  name="refresh-outline"
                  size={17}
                  color={COLORS.textPrimary}
                />
                <Text style={styles.retakeText}>Retake</Text>
              </Pressable>

              <Pressable
                onPress={handlePickFromGallery}
                style={({ pressed }) => [
                  styles.retakeBtn,
                  pressed && { opacity: 0.78 },
                ]}
              >
                <Ionicons
                  name="images-outline"
                  size={17}
                  color={COLORS.warmBronze}
                />
                <Text style={styles.retakeText}>Gallery</Text>
              </Pressable>

              <Pressable
                onPress={handleAnalyze}
                disabled={analysisState === 'loading'}
                style={({ pressed }) => [
                  styles.analyzeBtn,
                  analysisState === 'loading' && { opacity: 0.6 },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Ionicons name="sparkles" size={16} color={COLORS.bgDeep} />
                <Text style={styles.analyzeText}>
                  {analysisState === 'loading' ? 'Analyzing...' : 'Analyze'}
                </Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* Loading / Error / Structured Result */}
        {analysisState === 'loading' ? (
          <StatusStateView
            mode="loading"
            title="Analyzing Image with Gemini Vision"
            message="Compressing image and generating structured insights..."
          />
        ) : analysisState === 'error' ? (
          <StatusStateView
            mode="error"
            title="Vision Analysis Failed"
            message={errorMessage}
            actionLabel="Retry Analysis"
            onAction={handleAnalyze}
          />
        ) : analysisState === 'success' && scanResult ? (
          <View style={styles.resultStack}>
            <GlassCard warm contentStyle={styles.resultCard}>
              <View style={styles.resultHeader}>
                <View style={styles.resultBadges}>
                  <View style={styles.modeTag}>
                    <Text style={styles.modeTagText}>{scanResult.mode}</Text>
                  </View>
                  <View style={styles.langTag}>
                    <Text style={styles.langTagText}>
                      {scanResult.language === 'hi' ? 'हिन्दी' : 'EN'}
                    </Text>
                  </View>
                </View>

                <Pressable
                  onPress={handleSaveScan}
                  style={({ pressed }) => [
                    styles.savePill,
                    scanResult.saved && styles.savePillActive,
                    pressed && { opacity: 0.78 },
                  ]}
                >
                  <Ionicons
                    name={scanResult.saved ? 'bookmark' : 'bookmark-outline'}
                    size={15}
                    color={
                      scanResult.saved
                        ? COLORS.bgDeep
                        : COLORS.warmBronze
                    }
                  />
                  <Text
                    style={[
                      styles.savePillText,
                      scanResult.saved && styles.savePillTextActive,
                    ]}
                  >
                    {scanResult.saved ? 'Saved' : 'Save Scan'}
                  </Text>
                </Pressable>
              </View>

              <Text style={styles.resultTitle}>{scanResult.title}</Text>

              <StructuredBlock
                label="What is in the image?"
                text={scanResult.what_is_in_image}
              />
              <StructuredBlock
                label="Detailed explanation"
                text={scanResult.detailed_explanation}
              />
              <StructuredListBlock
                label="Important observations"
                items={scanResult.important_observations}
                bulletColor={COLORS.accentCyan}
              />
              <StructuredListBlock
                label="Possible uses"
                items={scanResult.possible_uses}
                bulletColor={COLORS.warmBronze}
              />
              <StructuredBlock
                label="Safety or care"
                text={scanResult.safety_or_care}
              />

              {/* Suggested Follow-up Questions */}
              {scanResult.suggested_follow_ups?.length > 0 ? (
                <View style={styles.sectionBlock}>
                  <Text style={styles.sectionLabel}>
                    Suggested follow-up questions
                  </Text>
                  <View style={styles.followChips}>
                    {scanResult.suggested_follow_ups.map((q) => (
                      <Pressable
                        key={q}
                        onPress={() => handleAskFollowUp(q)}
                        disabled={followUpLoading}
                        style={({ pressed }) => [
                          styles.followChip,
                          pressed && { opacity: 0.75 },
                        ]}
                      >
                        <Text style={styles.followChipText}>{q}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}

              {/* Follow-up History & Input */}
              <View style={styles.followUpSection}>
                <Text style={styles.sectionLabel}>Follow-up on this image</Text>

                {followUps.map((fu) => (
                  <View key={fu.id} style={styles.fuCard}>
                    <Text style={styles.fuQuestion}>Q: {fu.question}</Text>
                    <Text style={styles.fuAnswer}>{fu.answer}</Text>
                  </View>
                ))}

                {followUpError ? (
                  <Text style={styles.fuError}>{followUpError}</Text>
                ) : null}

                <View style={styles.fuInputRow}>
                  <TextInput
                    style={styles.fuInput}
                    value={followUpDraft}
                    onChangeText={setFollowUpDraft}
                    onSubmitEditing={() => handleAskFollowUp()}
                    placeholder="Ask a follow-up about this image..."
                    placeholderTextColor={COLORS.textMuted}
                  />
                  <Pressable
                    onPress={() => handleAskFollowUp()}
                    disabled={!followUpDraft.trim() || followUpLoading}
                    style={({ pressed }) => [
                      styles.fuSendBtn,
                      (!followUpDraft.trim() || followUpLoading) && {
                        opacity: 0.4,
                      },
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <Ionicons name="arrow-up" size={16} color={COLORS.bgDeep} />
                  </Pressable>
                </View>
              </View>

              <Pressable
                onPress={() =>
                  startNewChat(
                    `Discuss scan "${scanResult.title}": ${scanResult.what_is_in_image} ${scanResult.detailed_explanation}`
                  )
                }
                style={({ pressed }) => [
                  styles.chatLinkBtn,
                  pressed && { opacity: 0.8 },
                ]}
              >
                <Ionicons
                  name="chatbubble-ellipses-outline"
                  size={15}
                  color={COLORS.accentCyan}
                />
                <Text style={styles.chatLinkText}>Continue in AI Chat</Text>
              </Pressable>
            </GlassCard>
          </View>
        ) : null}
      </ScrollView>
    </AmbientBackdrop>
  );
}

function StructuredBlock({ label, text }) {
  if (!text) return null;
  return (
    <View style={styles.sectionBlock}>
      <Text style={styles.sectionLabel}>{label}</Text>
      <Text style={styles.sectionText}>{text}</Text>
    </View>
  );
}

function StructuredListBlock({ label, items, bulletColor }) {
  if (!items || items.length === 0) return null;
  return (
    <View style={styles.sectionBlock}>
      <Text style={styles.sectionLabel}>{label}</Text>
      <View style={styles.bulletList}>
        {items.map((item) => (
          <View key={item} style={styles.bulletRow}>
            <View style={[styles.bulletDot, { backgroundColor: bulletColor }]} />
            <Text style={styles.bulletText}>{item}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: SPACING.lg,
  },
  topTools: {
    flexDirection: 'row',
    gap: 8,
  },
  toolCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolCircleActive: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accentBorder,
  },
  viewfinderCard: {
    borderRadius: RADIUS.xl,
  },
  viewfinderInner: {
    padding: 10,
  },
  viewfinderCanvas: {
    height: 290,
    borderRadius: RADIUS.lg,
    backgroundColor: '#090A0D',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  previewBadge: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(6, 6, 8, 0.78)',
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
  },
  previewBadgeText: {
    color: COLORS.accentCyan,
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  permissionBox: {
    alignItems: 'center',
    paddingHorizontal: 22,
  },
  permissionTitle: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 12,
  },
  permissionDesc: {
    color: COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 6,
  },
  permissionActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  permPrimaryBtn: {
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentCyan,
  },
  permPrimaryText: {
    color: COLORS.bgDeep,
    fontSize: 12.5,
    fontWeight: '700',
  },
  permSecondaryBtn: {
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.warmBronzeMuted,
    borderWidth: 1,
    borderColor: 'rgba(196, 154, 108, 0.35)',
  },
  permSecondaryText: {
    color: COLORS.textPrimary,
    fontSize: 12.5,
    fontWeight: '700',
  },
  gridOverlay: {
    ...StyleSheet.absoluteFillObject,
  },
  gridLineV1: {
    position: 'absolute',
    left: '33.3%',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  gridLineV2: {
    position: 'absolute',
    left: '66.6%',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  gridLineH1: {
    position: 'absolute',
    top: '33.3%',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  gridLineH2: {
    position: 'absolute',
    top: '66.6%',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  corner: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderColor: COLORS.accentCyan,
  },
  cornerTL: {
    top: 14,
    left: 14,
    borderTopWidth: 2.5,
    borderLeftWidth: 2.5,
    borderTopLeftRadius: 6,
  },
  cornerTR: {
    top: 14,
    right: 14,
    borderTopWidth: 2.5,
    borderRightWidth: 2.5,
    borderTopRightRadius: 6,
  },
  cornerBL: {
    bottom: 14,
    left: 14,
    borderBottomWidth: 2.5,
    borderLeftWidth: 2.5,
    borderBottomLeftRadius: 6,
  },
  cornerBR: {
    bottom: 14,
    right: 14,
    borderBottomWidth: 2.5,
    borderRightWidth: 2.5,
    borderBottomRightRadius: 6,
  },
  captureControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    marginTop: 22,
    marginBottom: 16,
  },
  sideAction: {
    alignItems: 'center',
    gap: 6,
    minWidth: 72,
  },
  sideIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideLabel: {
    color: COLORS.textSecondary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  shutterOuter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    padding: 5,
    borderWidth: 2,
    borderColor: COLORS.accentCyan,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: '100%',
    height: '100%',
    borderRadius: 33,
    backgroundColor: COLORS.accentCyan,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewConfigWrap: {
    marginTop: 14,
    gap: 12,
    marginBottom: 14,
  },
  modesRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  modeChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  modeChipActive: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accentBorder,
  },
  modeText: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  modeTextActive: {
    color: COLORS.accentCyan,
    fontWeight: '700',
  },
  langRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
  },
  langChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  langChipActive: {
    backgroundColor: COLORS.warmBronzeMuted,
    borderColor: 'rgba(196, 154, 108, 0.45)',
  },
  langText: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  langTextActive: {
    color: COLORS.textPrimary,
    fontWeight: '700',
  },
  promptCard: {
    borderRadius: RADIUS.lg,
  },
  promptInner: {
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  promptInput: {
    color: COLORS.textPrimary,
    fontSize: 13.5,
  },
  analyzeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  retakeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  retakeText: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  analyzeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentCyan,
  },
  analyzeText: {
    color: COLORS.bgDeep,
    fontSize: 14,
    fontWeight: '700',
  },
  resultStack: {
    marginTop: 6,
  },
  resultCard: {
    padding: 18,
  },
  resultHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  resultBadges: {
    flexDirection: 'row',
    gap: 8,
  },
  modeTag: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentSoft,
  },
  modeTagText: {
    color: COLORS.accentCyan,
    fontSize: 11,
    fontWeight: '700',
  },
  langTag: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  langTagText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  savePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.warmBronzeMuted,
    borderWidth: 1,
    borderColor: 'rgba(196, 154, 108, 0.35)',
  },
  savePillActive: {
    backgroundColor: COLORS.warmBronze,
    borderColor: COLORS.warmBronze,
  },
  savePillText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  savePillTextActive: {
    color: COLORS.bgDeep,
  },
  resultTitle: {
    color: COLORS.textPrimary,
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 14,
  },
  sectionBlock: {
    marginBottom: 14,
  },
  sectionLabel: {
    color: COLORS.warmBronze,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
    marginBottom: 5,
  },
  sectionText: {
    color: COLORS.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
  },
  bulletList: {
    gap: 6,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  bulletDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 7,
  },
  bulletText: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
  },
  followChips: {
    gap: 8,
    marginTop: 4,
  },
  followChip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
  },
  followChipText: {
    color: COLORS.accentCyan,
    fontSize: 13,
    fontWeight: '600',
  },
  followUpSection: {
    marginTop: 6,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    gap: 10,
  },
  fuCard: {
    padding: 12,
    borderRadius: RADIUS.md,
    backgroundColor: 'rgba(6, 6, 8, 0.45)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    gap: 4,
  },
  fuQuestion: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  fuAnswer: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  fuError: {
    color: COLORS.danger,
    fontSize: 12.5,
  },
  fuInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(6, 6, 8, 0.6)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  fuInput: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 13.5,
    paddingVertical: 4,
  },
  fuSendBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.accentCyan,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatLinkBtn: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
  },
  chatLinkText: {
    color: COLORS.accentCyan,
    fontSize: 13,
    fontWeight: '700',
  },
});
