import React, { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MAX_SAVED_PRESETS, ModuleId, WorkspaceModuleMeta } from '@/constants/workspace';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useZuvoTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';

const CATEGORY_LABELS: Record<WorkspaceModuleMeta['category'], string> = {
  social: 'Social & Discovery',
  media: 'Stories, Video & Live',
  messaging: 'Messaging & Calls',
  profiles: 'Profiles & Communities',
  commerce: 'Marketplace & Careers',
};

export function WorkspaceSection() {
  const {
    config,
    savedPresets,
    manifest,
    builtinPresets,
    saving,
    isModuleEnabled,
    applyPreset,
    toggleModule,
    toggleWidget,
    saveCustomPreset,
    renamePreset,
    deletePreset,
  } = useWorkspace();
  const { theme } = useZuvoTheme();
  const { showToast } = useToast();

  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [expandedModules, setExpandedModules] = useState(false);

  const groupedModules = manifest.reduce<Record<string, WorkspaceModuleMeta[]>>((acc, mod) => {
    if (!acc[mod.category]) acc[mod.category] = [];
    acc[mod.category].push(mod);
    return acc;
  }, {});

  const handleApplyPreset = async (id: string, name: string) => {
    try {
      await applyPreset(id);
      showToast(`Applied "${name}" workspace`, 'success');
    } catch {
      showToast('Failed to switch preset', 'error');
    }
  };

  const handleToggleModule = async (id: ModuleId) => {
    try {
      await toggleModule(id);
    } catch (err: any) {
      showToast(err?.message || 'Keep at least one module active', 'info');
    }
  };

  const handleSavePreset = async () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      showToast('Enter a preset name first', 'error');
      return;
    }
    try {
      const created = await saveCustomPreset({
        name: trimmed,
        description: `${config.enabledModules.length} enabled modules`,
      });
      if (created) {
        setNewName('');
        showToast(`Saved "${trimmed}"`, 'success');
      }
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Could not save preset', 'error');
    }
  };

  const handleRename = async (presetId: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) return;
    try {
      await renamePreset(presetId, { name: trimmed });
      setEditingId(null);
      setEditingName('');
      showToast('Preset renamed', 'success');
    } catch {
      showToast('Rename failed', 'error');
    }
  };

  return (
    <View style={{ marginBottom: 8 }}>
      <View style={styles.headerRow}>
        <Text style={[styles.sectionTitle, { color: theme.primary }]}>Workspace &amp; Presets</Text>
        <TouchableOpacity onPress={() => handleApplyPreset('standard', 'Standard')} disabled={saving}>
          <Text style={[styles.resetText, { color: theme.secondary }]}>Reset Standard</Text>
        </TouchableOpacity>
      </View>

      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderRadius: theme.radiusCard,
          },
        ]}
      >
        <Text style={[styles.subLabel, { color: theme.secondary }]}>
          Built-in Experiences ({config.enabledModules.length} active)
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.presetRow}>
          {builtinPresets.map((preset) => {
            const active = config.activePresetId === preset.id;
            return (
              <TouchableOpacity
                key={preset.id}
                onPress={() => handleApplyPreset(preset.id, preset.name)}
                style={[
                  styles.presetChip,
                  {
                    backgroundColor: active ? theme.primary : theme.surfaceSubtle,
                    borderColor: active ? theme.primary : theme.borderStrong,
                  },
                ]}
              >
                <Text style={[styles.presetTitle, { color: active ? theme.primaryForeground : theme.primary }]}>
                  {preset.name}
                </Text>
                <Text
                  numberOfLines={2}
                  style={[
                    styles.presetSub,
                    { color: active ? theme.primaryForeground : theme.secondary, opacity: active ? 0.85 : 1 },
                  ]}
                >
                  {preset.enabledModules.length} features
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <Text style={[styles.subLabel, { color: theme.secondary, marginTop: 14 }]}>
          Saved Custom Presets ({savedPresets.length}/{MAX_SAVED_PRESETS})
        </Text>
        {savedPresets.map((preset) => {
          const pid = preset.presetId || preset.id;
          const active = config.activePresetId === pid;
          const isEditing = editingId === pid;
          return (
            <View
              key={pid}
              style={[
                styles.savedRow,
                {
                  backgroundColor: theme.surfaceSubtle,
                  borderColor: active ? theme.primary : theme.border,
                },
              ]}
            >
              {isEditing ? (
                <View style={styles.editRow}>
                  <TextInput
                    style={[styles.input, { flex: 1, color: theme.primary, borderColor: theme.borderStrong, backgroundColor: theme.surface }]}
                    value={editingName}
                    onChangeText={setEditingName}
                    placeholder="Preset name"
                    placeholderTextColor={theme.muted}
                  />
                  <TouchableOpacity
                    style={[styles.smallBtn, { backgroundColor: theme.primary }]}
                    onPress={() => handleRename(pid)}
                  >
                    <Text style={{ color: theme.primaryForeground, fontSize: 12, fontWeight: '700' }}>Save</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.rowBetween}>
                  <TouchableOpacity style={{ flex: 1 }} onPress={() => handleApplyPreset(pid, preset.name)}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={{ color: theme.primary, fontSize: 13, fontWeight: '700' }}>{preset.name}</Text>
                      {active && <Ionicons name="checkmark-circle" size={14} color={theme.success} />}
                    </View>
                    <Text style={{ color: theme.secondary, fontSize: 11 }}>{preset.enabledModules.length} modules</Text>
                  </TouchableOpacity>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TouchableOpacity
                      onPress={() => {
                        setEditingId(pid);
                        setEditingName(preset.name);
                      }}
                    >
                      <Ionicons name="create-outline" size={18} color={theme.secondary} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        deletePreset(pid)
                          .then(() => showToast(`Deleted "${preset.name}"`, 'info'))
                          .catch(() => showToast('Failed to delete preset', 'error'));
                      }}
                    >
                      <Ionicons name="trash-outline" size={18} color={theme.danger} />
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          );
        })}

        {savedPresets.length < MAX_SAVED_PRESETS && (
          <View style={styles.saveRow}>
            <TextInput
              style={[styles.input, { flex: 1, color: theme.primary, borderColor: theme.borderStrong, backgroundColor: theme.surfaceSubtle }]}
              value={newName}
              onChangeText={setNewName}
              placeholder="Save current layout as..."
              placeholderTextColor={theme.muted}
              maxLength={40}
            />
            <TouchableOpacity
              style={[styles.saveBtn, { backgroundColor: theme.primary, opacity: newName.trim() ? 1 : 0.5 }]}
              disabled={!newName.trim() || saving}
              onPress={handleSavePreset}
            >
              <Text style={{ color: theme.primaryForeground, fontSize: 12, fontWeight: '700' }}>Save</Text>
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity
          style={[styles.expandBtn, { borderColor: theme.borderStrong }]}
          onPress={() => setExpandedModules((p) => !p)}
        >
          <Text style={{ color: theme.primary, fontSize: 13, fontWeight: '600' }}>
            {expandedModules ? 'Hide Individual Module Toggles' : 'Fine-tune Individual Modules & Widgets'}
          </Text>
          <Ionicons name={expandedModules ? 'chevron-up' : 'chevron-down'} size={16} color={theme.secondary} />
        </TouchableOpacity>

        {expandedModules && (
          <View style={{ marginTop: 12, gap: 14 }}>
            {(Object.keys(CATEGORY_LABELS) as WorkspaceModuleMeta['category'][]).map((cat) => {
              const items = groupedModules[cat] || [];
              if (!items.length) return null;
              return (
                <View key={cat} style={{ gap: 8 }}>
                  <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '700' }}>{CATEGORY_LABELS[cat]}</Text>
                  {items.map((mod) => {
                    const enabled = isModuleEnabled(mod.id);
                    return (
                      <View key={mod.id} style={styles.moduleRow}>
                        <View style={{ flex: 1, paddingRight: 10 }}>
                          <Text style={{ color: theme.primary, fontSize: 13, fontWeight: '600' }}>
                            {mod.label}
                            {mod.phase > 1 ? ` (Phase ${mod.phase})` : ''}
                          </Text>
                          <Text style={{ color: theme.secondary, fontSize: 11 }}>{mod.description}</Text>
                        </View>
                        <Switch
                          value={enabled}
                          onValueChange={() => handleToggleModule(mod.id)}
                          trackColor={{ false: theme.surfaceElevated, true: theme.primary }}
                          thumbColor={enabled ? theme.primaryForeground : theme.secondary}
                        />
                      </View>
                    );
                  })}
                </View>
              );
            })}

            <View style={{ gap: 8, paddingTop: 8, borderTopWidth: 1, borderColor: theme.border }}>
              <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '700' }}>Home Widgets</Text>
              {(
                [
                  { key: 'forYouFeed', label: 'Home Feed Stream' },
                  { key: 'storyBar', label: 'Stories Bar' },
                  { key: 'notesStrip', label: 'Inbox Notes Strip' },
                  { key: 'trendingTags', label: 'Trending Tags' },
                  { key: 'nearbyListings', label: 'Nearby Listings' },
                ] as const
              ).map((w) => {
                const active = Boolean(config.homeWidgets?.[w.key]);
                return (
                  <View key={w.key} style={styles.moduleRow}>
                    <Text style={{ color: theme.primary, fontSize: 13, fontWeight: '600' }}>{w.label}</Text>
                    <Switch
                      value={active}
                      onValueChange={() => toggleWidget(w.key)}
                      trackColor={{ false: theme.surfaceElevated, true: theme.primary }}
                      thumbColor={active ? theme.primaryForeground : theme.secondary}
                    />
                  </View>
                );
              })}
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
    marginBottom: 8,
  },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  resetText: { fontSize: 12, fontWeight: '600' },
  card: { padding: 14, borderWidth: 1 },
  subLabel: { fontSize: 12, fontWeight: '600', marginBottom: 8 },
  presetRow: { gap: 8, paddingRight: 8 },
  presetChip: {
    width: 142,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  presetTitle: { fontSize: 12, fontWeight: '700' },
  presetSub: { fontSize: 11 },
  savedRow: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  saveRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
  },
  smallBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  saveBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  expandBtn: {
    marginTop: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  moduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
});
