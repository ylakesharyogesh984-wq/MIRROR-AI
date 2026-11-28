import { useMemo, useState } from 'react';
import {
  Modal,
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
import ScreenHeader from '../components/ScreenHeader';
import StatusStateView from '../components/StatusStateView';
import { useAppState } from '../context/AppStateContext';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';

const SCOPE_TABS = ['All', 'Scans', 'Favorites', 'Chats', 'Documents'];

export default function HistoryScreen() {
  const insets = useSafeAreaInsets();
  const {
    scans,
    conversations,
    documents,
    savedItems,
    preferences,
    syncScansFromBackend,
    syncChatsFromBackend,
    syncDocumentsFromBackend,
    toggleSaveScan,
    deleteScan,
    openConversation,
    deleteChatThread,
    toggleSaveDocument,
    deleteBackendDocument,
    clearHistoryWithScope,
    startNewChat,
    openScreen,
    resetDemoData,
  } = useAppState();

  const [query, setQuery] = useState('');
  const [scopeTab, setScopeTab] = useState('All');
  const [viewState, setViewState] = useState('ready'); // 'ready' | 'loading'
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearScope, setClearScope] = useState('all');

  const q = query.trim().toLowerCase();

  const matchingScans = useMemo(() => {
    if (!['All', 'Scans', 'Favorites'].includes(scopeTab)) return [];
    return scans.filter((scan) => {
      if (scopeTab === 'Favorites' && !scan.saved) return false;
      if (!q) return true;
      return (
        scan.title.toLowerCase().includes(q) ||
        scan.summary.toLowerCase().includes(q) ||
        scan.category.toLowerCase().includes(q)
      );
    });
  }, [scans, scopeTab, q]);

  const matchingChats = useMemo(() => {
    if (!['All', 'Chats'].includes(scopeTab)) return [];
    return conversations.filter((conv) => {
      if (!q) return true;
      return (
        conv.title.toLowerCase().includes(q) ||
        conv.preview.toLowerCase().includes(q) ||
        conv.messages.some((m) => m.text.toLowerCase().includes(q))
      );
    });
  }, [conversations, scopeTab, q]);

  const matchingDocs = useMemo(() => {
    if (!['All', 'Documents'].includes(scopeTab)) return [];
    return documents.filter((doc) => {
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.summary.toLowerCase().includes(q)
      );
    });
  }, [documents, scopeTab, q]);

  const totalShown =
    matchingScans.length + matchingChats.length + matchingDocs.length;

  const handleRefresh = async () => {
    setViewState('loading');
    await Promise.all([
      syncScansFromBackend(),
      syncChatsFromBackend(),
      syncDocumentsFromBackend(),
    ]);
    setViewState('ready');
  };

  const handleConfirmClear = async () => {
    await clearHistoryWithScope(clearScope);
    setClearModalOpen(false);
  };

  const dense = preferences.compactCards;

  return (
    <AmbientBackdrop>
      <View style={{ paddingTop: Math.max(insets.top + 4, 16) }}>
        <ScreenHeader
          eyebrow="TIMELINE & ARCHIVE"
          title="History"
          subtitle={`${scans.length} scans • ${conversations.length} chats • ${documents.length} docs`}
          rightAction={
            <View style={styles.headerActions}>
              <Pressable
                onPress={handleRefresh}
                style={({ pressed }) => [
                  styles.iconBtn,
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Ionicons
                  name="refresh-outline"
                  size={17}
                  color={COLORS.textSecondary}
                />
              </Pressable>
              <Pressable
                onPress={() => {
                  setClearScope('all');
                  setClearModalOpen(true);
                }}
                style={({ pressed }) => [
                  styles.iconBtn,
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Ionicons
                  name="trash-outline"
                  size={17}
                  color={COLORS.danger}
                />
              </Pressable>
              <Pressable
                onPress={() => openScreen('SavedItems')}
                style={({ pressed }) => [
                  styles.vaultPill,
                  pressed && { opacity: 0.78 },
                ]}
              >
                <Ionicons
                  name="bookmark"
                  size={14}
                  color={COLORS.warmBronze}
                />
                <Text style={styles.vaultText}>Saved ({savedItems.length})</Text>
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
          { paddingBottom: Math.max(insets.bottom + 112, 120) },
        ]}
      >
        {/* Local Search across Scans, Chats, and Documents */}
        <GlassCard style={styles.searchCard} contentStyle={styles.searchInner}>
          <Ionicons name="search-outline" size={18} color={COLORS.textMuted} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder="Search scans, chats, and documents locally..."
            placeholderTextColor={COLORS.textMuted}
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons
                name="close-circle"
                size={17}
                color={COLORS.textSecondary}
              />
            </Pressable>
          ) : null}
        </GlassCard>

        {/* Scope Tabs */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filtersRow}
        >
          {SCOPE_TABS.map((tab) => {
            const active = scopeTab === tab;
            return (
              <Pressable
                key={tab}
                onPress={() => setScopeTab(tab)}
                style={[styles.filterChip, active && styles.filterChipActive]}
              >
                <Text
                  style={[
                    styles.filterText,
                    active && styles.filterTextActive,
                  ]}
                >
                  {tab}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {viewState === 'loading' ? (
          <StatusStateView
            mode="loading"
            title="Syncing Local History"
            message="Refreshing scans, chats, and documents from SQLite..."
          />
        ) : totalShown === 0 ? (
          <StatusStateView
            mode="empty"
            icon="time-outline"
            title="No Matching History"
            message={
              scans.length === 0 && conversations.length === 0 && documents.length === 0
                ? 'Your local history is clear. Start a scan, chat, or restore demo items.'
                : 'No records matched your search or selected history tab.'
            }
            actionLabel={
              scans.length === 0 && conversations.length === 0
                ? 'Restore Demo Data'
                : 'Reset Filter'
            }
            onAction={() => {
              if (scans.length === 0 && conversations.length === 0) {
                resetDemoData();
              } else {
                setQuery('');
                setScopeTab('All');
              }
            }}
          />
        ) : (
          <View style={styles.sectionsStack}>
            {/* Scans & Favorites */}
            {matchingScans.length > 0 ? (
              <View style={styles.list}>
                <Text style={styles.groupLabel}>
                  {scopeTab === 'Favorites' ? 'FAVORITE SCANS' : 'VISUAL SCANS'}
                </Text>
                {matchingScans.map((scan) => (
                  <GlassCard
                    key={scan.id}
                    contentStyle={[styles.cardContent, dense && styles.cardDense]}
                  >
                    <View style={styles.cardTop}>
                      <View style={styles.badgeRow}>
                        <View style={styles.categoryBadge}>
                          <Text style={styles.categoryText}>
                            {scan.category}
                          </Text>
                        </View>
                        <Text style={styles.confidenceText}>
                          {scan.fromBackend
                            ? `${scan.language === 'hi' ? 'हिन्दी' : 'EN'} • SQLite`
                            : scan.confidence}
                        </Text>
                      </View>
                      <Text style={styles.timeText}>{scan.timestamp}</Text>
                    </View>

                    <Text style={styles.titleText}>{scan.title}</Text>
                    <Text
                      style={styles.summaryText}
                      numberOfLines={dense ? 2 : 4}
                    >
                      {scan.summary}
                    </Text>

                    <View style={styles.cardActions}>
                      <Pressable
                        onPress={() =>
                          startNewChat(
                            `Explain more about "${scan.title}": ${scan.summary}`
                          )
                        }
                        style={({ pressed }) => [
                          styles.askChip,
                          pressed && { opacity: 0.78 },
                        ]}
                      >
                        <Ionicons
                          name="sparkles-outline"
                          size={14}
                          color={COLORS.accentCyan}
                        />
                        <Text style={styles.askChipText}>Ask AI</Text>
                      </Pressable>

                      <View style={styles.rightBtns}>
                        <Pressable
                          onPress={() => toggleSaveScan(scan.id)}
                          hitSlop={8}
                          style={styles.actionIconBtn}
                        >
                          <Ionicons
                            name={scan.saved ? 'star' : 'star-outline'}
                            size={17}
                            color={
                              scan.saved
                                ? COLORS.warmBronze
                                : COLORS.textSecondary
                            }
                          />
                        </Pressable>
                        <Pressable
                          onPress={() => deleteScan(scan.id)}
                          hitSlop={8}
                          style={styles.actionIconBtn}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={17}
                            color={COLORS.textMuted}
                          />
                        </Pressable>
                      </View>
                    </View>
                  </GlassCard>
                ))}
              </View>
            ) : null}

            {/* Chat History */}
            {matchingChats.length > 0 ? (
              <View style={styles.list}>
                <Text style={styles.groupLabel}>CHAT CONVERSATIONS</Text>
                {matchingChats.map((conv) => (
                  <GlassCard
                    key={conv.id}
                    warm
                    onPress={() => openConversation(conv.id)}
                    contentStyle={[styles.cardContent, dense && styles.cardDense]}
                  >
                    <View style={styles.cardTop}>
                      <View style={styles.badgeRow}>
                        <View style={styles.warmBadge}>
                          <Text style={styles.warmBadgeText}>
                            {conv.messages.length} msgs
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.timeText}>{conv.updatedAt}</Text>
                    </View>

                    <Text style={styles.titleText}>{conv.title}</Text>
                    <Text style={styles.summaryText} numberOfLines={2}>
                      {conv.preview}
                    </Text>

                    <View style={styles.cardActions}>
                      <View style={styles.askChip}>
                        <Ionicons
                          name="chatbubble-outline"
                          size={13}
                          color={COLORS.accentCyan}
                        />
                        <Text style={styles.askChipText}>Open Thread</Text>
                      </View>
                      <Pressable
                        onPress={() => deleteChatThread(conv.id)}
                        hitSlop={8}
                        style={styles.actionIconBtn}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={17}
                          color={COLORS.textMuted}
                        />
                      </Pressable>
                    </View>
                  </GlassCard>
                ))}
              </View>
            ) : null}

            {/* Document History */}
            {matchingDocs.length > 0 ? (
              <View style={styles.list}>
                <Text style={styles.groupLabel}>DOCUMENT ANALYSES</Text>
                {matchingDocs.map((doc) => (
                  <GlassCard
                    key={doc.id}
                    onPress={() => openScreen('Document')}
                    contentStyle={[styles.cardContent, dense && styles.cardDense]}
                  >
                    <View style={styles.cardTop}>
                      <View style={styles.categoryBadge}>
                        <Text style={styles.categoryText}>{doc.fileType}</Text>
                      </View>
                      <Text style={styles.timeText}>{doc.updatedAt}</Text>
                    </View>

                    <Text style={styles.titleText}>{doc.title}</Text>
                    <Text style={styles.summaryText} numberOfLines={2}>
                      {doc.summary}
                    </Text>

                    <View style={styles.cardActions}>
                      <View style={styles.askChip}>
                        <Ionicons
                          name="document-text-outline"
                          size={13}
                          color={COLORS.accentCyan}
                        />
                        <Text style={styles.askChipText}>Inspect Document</Text>
                      </View>
                      <View style={styles.rightBtns}>
                        <Pressable
                          onPress={() => toggleSaveDocument(doc.id)}
                          hitSlop={8}
                          style={styles.actionIconBtn}
                        >
                          <Ionicons
                            name={doc.saved ? 'bookmark' : 'bookmark-outline'}
                            size={16}
                            color={
                              doc.saved
                                ? COLORS.warmBronze
                                : COLORS.textSecondary
                            }
                          />
                        </Pressable>
                        {doc.fromBackend ? (
                          <Pressable
                            onPress={() => deleteBackendDocument(doc.id)}
                            hitSlop={8}
                            style={styles.actionIconBtn}
                          >
                            <Ionicons
                              name="trash-outline"
                              size={17}
                              color={COLORS.textMuted}
                            />
                          </Pressable>
                        ) : null}
                      </View>
                    </View>
                  </GlassCard>
                ))}
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>

      {/* Clear History Confirmation Modal */}
      <Modal
        visible={clearModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setClearModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <GlassCard style={styles.modalCard} contentStyle={styles.modalContent}>
            <Text style={styles.modalTitle}>Clear History</Text>
            <Text style={styles.modalSubtitle}>
              Choose what to permanently remove from your SQLite database:
            </Text>

            <View style={styles.scopeChoices}>
              {[
                { key: 'scans', label: 'Scans Only' },
                { key: 'chats', label: 'Chats Only' },
                { key: 'documents', label: 'Documents Only' },
                { key: 'all', label: 'All History & Memory' },
              ].map((opt) => {
                const active = clearScope === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => setClearScope(opt.key)}
                    style={[
                      styles.scopeBtn,
                      active && styles.scopeBtnActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.scopeBtnText,
                        active && styles.scopeBtnTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setClearModalOpen(false)}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleConfirmClear}
                style={styles.modalDeleteBtn}
              >
                <Text style={styles.modalDeleteText}>Confirm Clear</Text>
              </Pressable>
            </View>
          </GlassCard>
        </View>
      </Modal>
    </AmbientBackdrop>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: SPACING.lg,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vaultPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.warmBronzeMuted,
    borderWidth: 1,
    borderColor: 'rgba(196, 154, 108, 0.35)',
  },
  vaultText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  searchCard: {
    borderRadius: RADIUS.xl,
    marginBottom: 12,
  },
  searchInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 14,
  },
  filtersRow: {
    gap: 8,
    paddingBottom: 14,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  filterChipActive: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accentBorder,
  },
  filterText: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  filterTextActive: {
    color: COLORS.accentCyan,
    fontWeight: '700',
  },
  sectionsStack: {
    gap: 20,
  },
  groupLabel: {
    color: COLORS.warmBronze,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 2,
  },
  list: {
    gap: 10,
  },
  cardContent: {
    padding: 16,
  },
  cardDense: {
    padding: 12,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  categoryBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentSoft,
  },
  categoryText: {
    color: COLORS.accentCyan,
    fontSize: 11,
    fontWeight: '700',
  },
  warmBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.warmBronzeMuted,
  },
  warmBadgeText: {
    color: COLORS.warmBronze,
    fontSize: 11,
    fontWeight: '700',
  },
  confidenceText: {
    color: COLORS.warmBronze,
    fontSize: 11.5,
    fontWeight: '600',
  },
  timeText: {
    color: COLORS.textMuted,
    fontSize: 11.5,
  },
  titleText: {
    color: COLORS.textPrimary,
    fontSize: 15.5,
    fontWeight: '700',
  },
  summaryText: {
    color: COLORS.textSecondary,
    fontSize: 13.5,
    lineHeight: 19.5,
    marginTop: 4,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.07)',
  },
  askChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
  },
  askChipText: {
    color: COLORS.accentCyan,
    fontSize: 12,
    fontWeight: '700',
  },
  rightBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  actionIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    alignItems: 'center',
    justifyContent: 'center',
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
  modalSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  scopeChoices: {
    gap: 8,
  },
  scopeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: RADIUS.md,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  scopeBtnActive: {
    backgroundColor: COLORS.dangerSoft,
    borderColor: 'rgba(248, 113, 113, 0.45)',
  },
  scopeBtnText: {
    color: COLORS.textSecondary,
    fontSize: 13.5,
    fontWeight: '600',
  },
  scopeBtnTextActive: {
    color: COLORS.danger,
    fontWeight: '700',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 6,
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
  modalDeleteBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.danger,
  },
  modalDeleteText: {
    color: COLORS.bgDeep,
    fontSize: 13,
    fontWeight: '700',
  },
});
