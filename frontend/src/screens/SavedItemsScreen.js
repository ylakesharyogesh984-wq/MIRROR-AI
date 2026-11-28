import { useMemo, useState } from 'react';
import {
  Clipboard,
  Modal,
  Platform,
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
import StatusStateView from '../components/StatusStateView';
import { useAppState } from '../context/AppStateContext';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';

const CATEGORIES = ['All', 'Note', 'Vision', 'Document', 'Assistant'];

export default function SavedItemsScreen() {
  const insets = useSafeAreaInsets();
  const {
    goBack,
    savedItems,
    preferences,
    saveCustomItem,
    editSavedItem,
    removeSavedItem,
    startNewChat,
    resetDemoData,
    showToast,
  } = useAppState();

  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');

  // Add / Edit Memory Note Modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftMemoryActive, setDraftMemoryActive] = useState(true);

  const visibleItems = useMemo(() => {
    return savedItems.filter((item) => {
      const catOk = category === 'All' || item.category === category;
      const q = query.trim().toLowerCase();
      const textOk =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q);
      return catOk && textOk;
    });
  }, [savedItems, category, query]);

  const openNewNoteModal = () => {
    setEditingItemId(null);
    setDraftTitle('');
    setDraftContent('');
    setDraftMemoryActive(true);
    setEditorOpen(true);
  };

  const openEditModal = (item) => {
    setEditingItemId(item.id);
    setDraftTitle(item.title);
    setDraftContent(item.content);
    setDraftMemoryActive(item.isMemoryActive !== false);
    setEditorOpen(true);
  };

  const handleSaveEditor = async () => {
    if (!draftTitle.trim() || !draftContent.trim()) {
      showToast('Title and note content are required');
      return;
    }

    if (editingItemId) {
      await editSavedItem(editingItemId, {
        title: draftTitle.trim(),
        content: draftContent.trim(),
        isMemoryActive: draftMemoryActive,
      });
    } else {
      await saveCustomItem({
        title: draftTitle.trim(),
        content: draftContent.trim(),
        category: 'Note',
        source: 'Personal Memory',
        isMemoryActive: draftMemoryActive,
      });
    }
    setEditorOpen(false);
  };

  const handleCopyItem = async (text) => {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        Clipboard.setString(text);
      }
      showToast('Copied saved insight');
    } catch {
      showToast('Unable to copy text');
    }
  };

  return (
    <AmbientBackdrop>
      <View style={{ paddingTop: Math.max(insets.top + 4, 16) }}>
        <ScreenHeader
          eyebrow="KNOWLEDGE VAULT & MEMORY"
          title="Saved Items"
          subtitle={
            preferences.memoryEnabled
              ? `${savedItems.length} saved • Relevant memory active`
              : `${savedItems.length} saved • AI memory paused`
          }
          onBack={goBack}
          rightAction={
            <Pressable
              onPress={openNewNoteModal}
              style={({ pressed }) => [
                styles.addBtn,
                pressed && { opacity: 0.8 },
              ]}
            >
              <Ionicons name="add" size={16} color={COLORS.bgDeep} />
              <Text style={styles.addBtnText}>Memory</Text>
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
        <GlassCard style={styles.searchCard} contentStyle={styles.searchInner}>
          <Ionicons name="search-outline" size={18} color={COLORS.textMuted} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder="Search saved items and memory notes..."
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

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {CATEGORIES.map((cat) => {
            const active = cat === category;
            return (
              <Pressable
                key={cat}
                onPress={() => setCategory(cat)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {cat}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {visibleItems.length === 0 ? (
          <StatusStateView
            mode="empty"
            icon="bookmarks-outline"
            title="Vault Empty"
            message={
              savedItems.length === 0
                ? 'Save AI answers, scans, documents, or tap + Memory to store personal notes.'
                : 'No saved items match the current search or filter.'
            }
            actionLabel={
              savedItems.length === 0 ? 'Add Memory Note' : 'Clear Filter'
            }
            onAction={() => {
              if (savedItems.length === 0) {
                openNewNoteModal();
              } else {
                setCategory('All');
                setQuery('');
              }
            }}
          />
        ) : (
          <View style={styles.list}>
            {visibleItems.map((item) => {
              const memActive = item.isMemoryActive !== false;
              return (
                <GlassCard key={item.id} warm contentStyle={styles.cardContent}>
                  <View style={styles.cardTop}>
                    <View style={styles.topBadges}>
                      <View style={styles.badge}>
                        <Text style={styles.badgeText}>{item.category}</Text>
                      </View>
                      <Pressable
                        onPress={() =>
                          editSavedItem(item.id, {
                            isMemoryActive: !memActive,
                          })
                        }
                        style={[
                          styles.memChip,
                          memActive && styles.memChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.memChipText,
                            memActive && styles.memChipTextActive,
                          ]}
                        >
                          {memActive ? 'AI Memory On' : 'Vault Only'}
                        </Text>
                      </Pressable>
                    </View>
                    <Text style={styles.metaText}>{item.timestamp}</Text>
                  </View>

                  <Text style={styles.title}>{item.title}</Text>
                  <Text style={styles.body}>{item.content}</Text>
                  <Text style={styles.source}>Source: {item.source}</Text>

                  <View style={styles.footer}>
                    <Pressable
                      onPress={() =>
                        startNewChat(
                          `Expand on saved note "${item.title}": ${item.content}`
                        )
                      }
                      style={({ pressed }) => [
                        styles.askBtn,
                        pressed && { opacity: 0.78 },
                      ]}
                    >
                      <Ionicons
                        name="sparkles-outline"
                        size={14}
                        color={COLORS.accentCyan}
                      />
                      <Text style={styles.askText}>Use in Chat</Text>
                    </Pressable>

                    <View style={styles.iconActions}>
                      <Pressable
                        onPress={() => openEditModal(item)}
                        style={styles.iconBtn}
                      >
                        <Ionicons
                          name="pencil-outline"
                          size={15}
                          color={COLORS.textSecondary}
                        />
                      </Pressable>
                      <Pressable
                        onPress={() => handleCopyItem(item.content)}
                        style={styles.iconBtn}
                      >
                        <Ionicons
                          name="copy-outline"
                          size={15}
                          color={COLORS.textSecondary}
                        />
                      </Pressable>
                      <Pressable
                        onPress={() => removeSavedItem(item.id)}
                        style={styles.iconBtn}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={15}
                          color={COLORS.textMuted}
                        />
                      </Pressable>
                    </View>
                  </View>
                </GlassCard>
              );
            })}
          </View>
        )}

        {savedItems.length === 0 ? (
          <Pressable
            onPress={resetDemoData}
            style={styles.restoreLink}
          >
            <Text style={styles.restoreLinkText}>Restore Demo Vault Items</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      {/* Add / Edit / Rename Modal */}
      <Modal
        visible={editorOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setEditorOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <GlassCard style={styles.modalCard} contentStyle={styles.modalContent}>
            <Text style={styles.modalTitle}>
              {editingItemId ? 'Edit Saved Item' : 'New Personal Memory Note'}
            </Text>

            <TextInput
              style={styles.modalInput}
              value={draftTitle}
              onChangeText={setDraftTitle}
              placeholder="Title (e.g. Workspace Setup)"
              placeholderTextColor={COLORS.textMuted}
            />

            <TextInput
              style={[styles.modalInput, styles.modalTextarea]}
              value={draftContent}
              onChangeText={setDraftContent}
              multiline
              placeholder="Write a helpful fact or preference to remember..."
              placeholderTextColor={COLORS.textMuted}
            />

            <View style={styles.switchRow}>
              <View style={styles.switchTextWrap}>
                <Text style={styles.switchLabel}>Allow AI Memory Recall</Text>
                <Text style={styles.switchSub}>
                  Send to AI Chat only when relevant to your question
                </Text>
              </View>
              <Switch
                value={draftMemoryActive}
                onValueChange={setDraftMemoryActive}
                trackColor={{
                  false: '#272429',
                  true: 'rgba(56, 189, 248, 0.45)',
                }}
                thumbColor={draftMemoryActive ? COLORS.accentCyan : '#A8A29E'}
              />
            </View>

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setEditorOpen(false)}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleSaveEditor}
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
  scrollContent: {
    paddingHorizontal: SPACING.lg,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentCyan,
  },
  addBtnText: {
    color: COLORS.bgDeep,
    fontSize: 12.5,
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
  filterRow: {
    gap: 8,
    paddingBottom: 14,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
  },
  chipActive: {
    backgroundColor: COLORS.warmBronzeMuted,
    borderColor: 'rgba(196, 154, 108, 0.45)',
  },
  chipText: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  chipTextActive: {
    color: COLORS.warmBronze,
    fontWeight: '700',
  },
  list: {
    gap: 12,
  },
  cardContent: {
    padding: 16,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  topBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  badge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.warmBronzeMuted,
  },
  badgeText: {
    color: COLORS.warmBronze,
    fontSize: 11,
    fontWeight: '700',
  },
  memChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  memChipActive: {
    backgroundColor: COLORS.accentSoft,
  },
  memChipText: {
    color: COLORS.textMuted,
    fontSize: 10.5,
    fontWeight: '600',
  },
  memChipTextActive: {
    color: COLORS.accentCyan,
    fontWeight: '700',
  },
  metaText: {
    color: COLORS.textMuted,
    fontSize: 11.5,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  body: {
    color: COLORS.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
    marginTop: 5,
  },
  source: {
    color: COLORS.textMuted,
    fontSize: 11.5,
    marginTop: 8,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.07)',
  },
  askBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentBorder,
  },
  askText: {
    color: COLORS.accentCyan,
    fontSize: 12,
    fontWeight: '700',
  },
  iconActions: {
    flexDirection: 'row',
    gap: 8,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  restoreLink: {
    alignItems: 'center',
    marginTop: 16,
    paddingVertical: 8,
  },
  restoreLinkText: {
    color: COLORS.accentCyan,
    fontSize: 13,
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
  modalInput: {
    backgroundColor: 'rgba(6, 6, 8, 0.65)',
    borderWidth: 1,
    borderColor: COLORS.glassBorder,
    borderRadius: RADIUS.sm,
    color: COLORS.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  modalTextarea: {
    minHeight: 90,
    textAlignVertical: 'top',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  switchTextWrap: {
    flex: 1,
  },
  switchLabel: {
    color: COLORS.textPrimary,
    fontSize: 13.5,
    fontWeight: '600',
  },
  switchSub: {
    color: COLORS.textSecondary,
    fontSize: 11.5,
    marginTop: 2,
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
