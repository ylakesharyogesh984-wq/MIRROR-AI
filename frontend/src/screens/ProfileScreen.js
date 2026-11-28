import { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AmbientBackdrop from '../components/AmbientBackdrop';
import GlassCard from '../components/GlassCard';
import ScreenHeader from '../components/ScreenHeader';
import SectionHeader from '../components/SectionHeader';
import { useAppState } from '../context/AppStateContext';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const {
    preferences,
    updatePreference,
    scans,
    conversations,
    documents,
    savedItems,
    apiUrl,
    setApiUrl,
    backendStatus,
    backendHealth,
    backendError,
    refreshBackendHealth,
    clearHistoryWithScope,
    openScreen,
    replayOnboarding,
    resetDemoData,
  } = useAppState();

  const [nameModalOpen, setNameModalOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState(preferences.displayName);
  const [confirmClearScope, setConfirmClearScope] = useState(null);

  const isChecking = backendStatus === 'checking';
  const isConnected = backendStatus === 'connected';

  const handleSaveName = async () => {
    if (!nameDraft.trim()) return;
    await updatePreference('displayName', nameDraft.trim());
    setNameModalOpen(false);
  };

  const handleConfirmClear = async () => {
    if (!confirmClearScope) return;
    await clearHistoryWithScope(confirmClearScope);
    setConfirmClearScope(null);
  };

  return (
    <AmbientBackdrop>
      <View style={{ paddingTop: Math.max(insets.top + 4, 16) }}>
        <ScreenHeader
          eyebrow="ACCOUNT & DATA"
          title="Profile & Settings"
          subtitle="Memory controls, preferences & SQLite data"
        />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom + 112, 120) },
        ]}
      >
        {/* Profile Summary with Editable Name */}
        <GlassCard warm contentStyle={styles.profileCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {preferences.displayName.slice(0, 1).toUpperCase()}
            </Text>
          </View>
          <View style={styles.profileMeta}>
            <Text style={styles.profileName}>{preferences.displayName}</Text>
            <Text style={styles.profileSub}>
              Android Personal AI • Local SQLite Storage
            </Text>
          </View>
          <Pressable
            onPress={() => {
              setNameDraft(preferences.displayName);
              setNameModalOpen(true);
            }}
            style={styles.editNameBtn}
          >
            <Ionicons
              name="pencil-outline"
              size={16}
              color={COLORS.warmBronze}
            />
          </Pressable>
        </GlassCard>

        <View style={styles.statsRow}>
          <StatCard label="Scans" value={scans.length} />
          <StatCard label="Chats" value={conversations.length} />
          <StatCard label="Docs" value={documents.length} />
          <StatCard
            label="Saved"
            value={savedItems.length}
            onPress={() => openScreen('SavedItems')}
          />
        </View>

        {/* Personal Memory & Privacy Controls */}
        <SectionHeader
          title="Personal Memory & Privacy"
          actionLabel="Manage notes"
          onAction={() => openScreen('SavedItems')}
        />
        <GlassCard accent contentStyle={styles.settingsList}>
          <ToggleRow
            icon="hardware-chip-outline"
            title="Use saved memory in AI Chat"
            subtitle="Only relevant explicit notes are shared; conversations are never auto-memorized"
            value={preferences.memoryEnabled}
            onValueChange={(v) => updatePreference('memoryEnabled', v)}
          />
          <View style={styles.divider} />
          <MenuRow
            icon="bookmarks-outline"
            label={`View & Edit Saved Memory (${savedItems.length})`}
            onPress={() => openScreen('SavedItems')}
          />
        </GlassCard>

        {/* Preserved Backend Connectivity */}
        <SectionHeader
          title="Backend Connectivity"
          actionLabel="Full diagnostics"
          onAction={() => openScreen('Diagnostics')}
        />
        <GlassCard contentStyle={styles.backendContent}>
          <View style={styles.backendTop}>
            <View style={styles.statusRow}>
              <View
                style={[
                  styles.dot,
                  isChecking
                    ? styles.dotChecking
                    : isConnected
                    ? styles.dotOk
                    : styles.dotErr,
                ]}
              />
              <Text style={styles.backendStatusText}>
                {isChecking
                  ? 'Checking FastAPI...'
                  : isConnected
                  ? 'FastAPI & SQLite Connected'
                  : 'Backend Unreachable'}
              </Text>
            </View>
            <Pressable
              onPress={() => refreshBackendHealth(apiUrl)}
              disabled={isChecking}
              style={({ pressed }) => [
                styles.retestBtn,
                pressed && { opacity: 0.78 },
              ]}
            >
              {isChecking ? (
                <ActivityIndicator size="small" color={COLORS.bgDeep} />
              ) : (
                <Text style={styles.retestText}>Test</Text>
              )}
            </Pressable>
          </View>

          <TextInput
            style={styles.urlInput}
            value={apiUrl}
            onChangeText={setApiUrl}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="http://localhost:8000"
            placeholderTextColor={COLORS.textMuted}
          />

          {backendHealth ? (
            <Text style={styles.backendDetail}>
              {backendHealth.service} v{backendHealth.version} • SQLite{' '}
              {backendHealth.database?.sqlite_version} •{' '}
              {backendHealth.gemini?.sdk}
            </Text>
          ) : backendError ? (
            <Text style={styles.backendErrText}>{backendError}</Text>
          ) : null}
        </GlassCard>

        {/* Preferences */}
        <SectionHeader title="Assistant Preferences" />
        <GlassCard contentStyle={styles.settingsList}>
          <ToggleRow
            icon="bookmark-outline"
            title="Auto-save captures to Vault"
            subtitle="Bookmark new visual scans automatically"
            value={preferences.autoSaveScans}
            onValueChange={(v) => updatePreference('autoSaveScans', v)}
          />
          <View style={styles.divider} />
          <ToggleRow
            icon="layers-outline"
            title="Compact history cards"
            subtitle="Use denser spacing in timelines"
            value={preferences.compactCards}
            onValueChange={(v) => updatePreference('compactCards', v)}
          />
        </GlassCard>

        {/* Data Management */}
        <SectionHeader title="Data Management" />
        <GlassCard contentStyle={styles.settingsList}>
          <MenuRow
            icon="scan-outline"
            label="Clear Scan History"
            danger
            onPress={() => setConfirmClearScope('scans')}
          />
          <View style={styles.divider} />
          <MenuRow
            icon="chatbubbles-outline"
            label="Clear Chat History"
            danger
            onPress={() => setConfirmClearScope('chats')}
          />
          <View style={styles.divider} />
          <MenuRow
            icon="document-text-outline"
            label="Clear Document History"
            danger
            onPress={() => setConfirmClearScope('documents')}
          />
          <View style={styles.divider} />
          <MenuRow
            icon="trash-outline"
            label="Clear All History & Memory"
            danger
            onPress={() => setConfirmClearScope('all')}
          />
          <View style={styles.divider} />
          <MenuRow
            icon="sparkles-outline"
            label="Replay Onboarding"
            onPress={replayOnboarding}
          />
          <View style={styles.divider} />
          <MenuRow
            icon="refresh-outline"
            label="Restore Demo Data"
            onPress={resetDemoData}
          />
        </GlassCard>
      </ScrollView>

      {/* Edit Display Name Modal */}
      <Modal
        visible={nameModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setNameModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <GlassCard style={styles.modalCard} contentStyle={styles.modalContent}>
            <Text style={styles.modalTitle}>Edit Profile Name</Text>
            <TextInput
              style={styles.urlInput}
              value={nameDraft}
              onChangeText={setNameDraft}
              placeholder="Your name"
              placeholderTextColor={COLORS.textMuted}
              autoFocus
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setNameModalOpen(false)}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleSaveName}
                style={styles.modalSaveBtn}
              >
                <Text style={styles.modalSaveText}>Save</Text>
              </Pressable>
            </View>
          </GlassCard>
        </View>
      </Modal>

      {/* Confirm Clear Data Modal */}
      <Modal
        visible={Boolean(confirmClearScope)}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmClearScope(null)}
      >
        <View style={styles.modalBackdrop}>
          <GlassCard style={styles.modalCard} contentStyle={styles.modalContent}>
            <Text style={styles.modalTitle}>Confirm Deletion</Text>
            <Text style={styles.modalDesc}>
              {confirmClearScope === 'all'
                ? 'This will permanently delete all scans, chat conversations, document analyses, and saved memory notes from SQLite.'
                : `This will permanently delete your ${confirmClearScope} history from SQLite.`}
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setConfirmClearScope(null)}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleConfirmClear}
                style={styles.modalDeleteBtn}
              >
                <Text style={styles.modalSaveText}>Delete</Text>
              </Pressable>
            </View>
          </GlassCard>
        </View>
      </Modal>
    </AmbientBackdrop>
  );
}

function StatCard({ label, value, onPress }) {
  return (
    <View style={styles.statCell}>
      <GlassCard onPress={onPress} contentStyle={styles.statInner}>
        <Text style={styles.statValue}>{value}</Text>
        <Text style={styles.statLabel}>{label}</Text>
      </GlassCard>
    </View>
  );
}

function ToggleRow({ icon, title, subtitle, value, onValueChange }) {
  return (
    <View style={styles.toggleRow}>
      <Ionicons name={icon} size={19} color={COLORS.warmBronze} />
      <View style={styles.toggleText}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowSub}>{subtitle}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: '#272429', true: 'rgba(56, 189, 248, 0.45)' }}
        thumbColor={value ? COLORS.accentCyan : '#A8A29E'}
      />
    </View>
  );
}

function MenuRow({ icon, label, onPress, danger = false }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.menuRow,
        pressed && { opacity: 0.72 },
      ]}
    >
      <Ionicons
        name={icon}
        size={19}
        color={danger ? COLORS.danger : COLORS.accentCyan}
      />
      <Text style={[styles.menuLabel, danger && { color: COLORS.danger }]}>
        {label}
      </Text>
      <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: SPACING.lg,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 18,
    marginBottom: 12,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.warmBronzeMuted,
    borderWidth: 1,
    borderColor: 'rgba(196, 154, 108, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: COLORS.warmBronze,
    fontSize: 21,
    fontWeight: '800',
  },
  profileMeta: {
    flex: 1,
  },
  profileName: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  profileSub: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    marginTop: 2,
  },
  editNameBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.warmBronzeMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    marginHorizontal: -4,
  },
  statCell: {
    flex: 1,
    paddingHorizontal: 4,
  },
  statInner: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  statValue: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '800',
  },
  statLabel: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  backendContent: {
    padding: 16,
    gap: 12,
  },
  backendTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotOk: { backgroundColor: COLORS.success },
  dotChecking: { backgroundColor: COLORS.warning },
  dotErr: { backgroundColor: COLORS.danger },
  backendStatusText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  retestBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentCyan,
  },
  retestText: {
    color: COLORS.bgDeep,
    fontSize: 12,
    fontWeight: '700',
  },
  urlInput: {
    backgroundColor: 'rgba(6, 6, 8, 0.6)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    borderRadius: RADIUS.sm,
    color: COLORS.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
  },
  backendDetail: {
    color: COLORS.textSecondary,
    fontSize: 12,
  },
  backendErrText: {
    color: COLORS.danger,
    fontSize: 12,
  },
  settingsList: {
    paddingVertical: 6,
    paddingHorizontal: 16,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  toggleText: {
    flex: 1,
  },
  rowTitle: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  rowSub: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
  },
  menuLabel: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.74)',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  modalCard: {
    borderRadius: RADIUS.lg,
  },
  modalContent: {
    padding: 18,
    gap: 12,
  },
  modalTitle: {
    color: COLORS.textPrimary,
    fontSize: 17,
    fontWeight: '700',
  },
  modalDesc: {
    color: COLORS.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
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
  modalDeleteBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.danger,
  },
  modalSaveText: {
    color: COLORS.bgDeep,
    fontSize: 13,
    fontWeight: '700',
  },
});
