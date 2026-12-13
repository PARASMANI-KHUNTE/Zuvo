import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { computeContrastForeground } from '@/constants/theme';
import { useZuvoTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';

const QUICK_ACCENTS = ['#FFFFFF', '#10B981', '#38BDF8', '#A78BFA', '#FB7185', '#F59E0B', '#09090B'];

export function AppearanceSection() {
  const { config, theme, presets, saving, updateTheme, resetTheme } = useZuvoTheme();
  const { showToast } = useToast();
  const [customHex, setCustomHex] = useState(config.accentHex || '');

  const applyPatch = async (patch: Parameters<typeof updateTheme>[0], msg?: string) => {
    try {
      await updateTheme(patch);
      if (msg) showToast(msg, 'success');
    } catch {
      showToast('Could not save appearance setting.', 'error');
    }
  };

  const handleApplyHex = () => {
    const trimmed = customHex.trim();
    if (!/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
      showToast('Enter a valid hex like #10B981', 'error');
      return;
    }
    applyPatch({ accentHex: trimmed.toUpperCase() }, 'Custom accent applied');
  };

  return (
    <View>
      <View style={styles.headerRow}>
        <Text style={[styles.sectionTitle, { color: theme.primary }]}>App Appearance & Theme</Text>
        <TouchableOpacity
          onPress={() => {
            setCustomHex('');
            resetTheme();
            showToast('Theme reset to Noir', 'info');
          }}
        >
          <Text style={[styles.resetText, { color: theme.secondary }]}>Reset</Text>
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
        <View style={styles.rowBetween}>
          <Text style={[styles.label, { color: theme.secondary }]}>Base Mode</Text>
          <View style={styles.pillRow}>
            {(['dark', 'light'] as const).map((m) => {
              const active = config.mode === m;
              return (
                <TouchableOpacity
                  key={m}
                  onPress={() => applyPatch({ mode: m }, `${m === 'light' ? 'Daylight' : 'Dark'} mode active`)}
                  style={[
                    styles.modePill,
                    {
                      backgroundColor: active ? theme.primary : theme.surfaceSubtle,
                      borderColor: active ? theme.primary : theme.borderStrong,
                    },
                  ]}
                >
                  <Ionicons
                    name={m === 'light' ? 'sunny-outline' : 'moon-outline'}
                    size={13}
                    color={active ? theme.primaryForeground : theme.secondary}
                  />
                  <Text
                    style={{
                      color: active ? theme.primaryForeground : theme.secondary,
                      fontSize: 12,
                      fontWeight: '600',
                      textTransform: 'capitalize',
                    }}
                  >
                    {m}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <Text style={[styles.label, { color: theme.secondary, marginTop: 4 }]}>Presets</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.presetRow}>
          {presets.map((p) => {
            const active = config.presetId === p.id;
            return (
              <TouchableOpacity
                key={p.id}
                onPress={() => {
                  setCustomHex('');
                  applyPatch({ presetId: p.id, mode: p.mode, accentHex: null }, `${p.name} applied`);
                }}
                style={[
                  styles.presetChip,
                  {
                    backgroundColor: active ? theme.surfaceElevated : theme.surfaceSubtle,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <View style={styles.swatchPair}>
                  <View style={[styles.swatchDot, { backgroundColor: p.background, borderColor: theme.borderStrong }]} />
                  <View style={[styles.swatchDot, { backgroundColor: p.primary, borderColor: theme.borderStrong }]} />
                </View>
                <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '600' }}>{p.name}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <Text style={[styles.label, { color: theme.secondary, marginTop: 6 }]}>Accent Color</Text>
        <View style={styles.accentRow}>
          {QUICK_ACCENTS.map((hex) => {
            const selected = (config.accentHex || theme.primary).toUpperCase() === hex;
            return (
              <TouchableOpacity
                key={hex}
                onPress={() => {
                  setCustomHex(hex);
                  applyPatch({ accentHex: hex }, 'Accent updated');
                }}
                style={[
                  styles.accentDot,
                  {
                    backgroundColor: hex,
                    borderColor: selected ? theme.primary : theme.borderStrong,
                    borderWidth: selected ? 2 : 1,
                  },
                ]}
              >
                {selected && <Ionicons name="checkmark" size={12} color={computeContrastForeground(hex)} />}
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.hexRow}>
          <TextInput
            value={customHex}
            onChangeText={setCustomHex}
            placeholder="#10B981"
            placeholderTextColor={theme.muted}
            maxLength={7}
            autoCapitalize="characters"
            style={[
              styles.hexInput,
              {
                backgroundColor: theme.surfaceSubtle,
                borderColor: theme.borderStrong,
                color: theme.primary,
              },
            ]}
          />
          <TouchableOpacity
            disabled={saving}
            onPress={handleApplyHex}
            style={[styles.applyBtn, { backgroundColor: theme.primary }]}
          >
            <Text style={{ color: theme.primaryForeground, fontWeight: '700', fontSize: 12 }}>Apply</Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.rowBetween, { marginTop: 6 }]}>
          <Text style={[styles.label, { color: theme.secondary }]}>Density</Text>
          <View style={styles.pillRow}>
            {(['comfortable', 'compact'] as const).map((d) => {
              const active = config.density === d;
              return (
                <TouchableOpacity
                  key={d}
                  onPress={() => applyPatch({ density: d })}
                  style={[
                    styles.modePill,
                    {
                      backgroundColor: active ? theme.primary : theme.surfaceSubtle,
                      borderColor: active ? theme.primary : theme.borderStrong,
                    },
                  ]}
                >
                  <Text style={{ color: active ? theme.primaryForeground : theme.secondary, fontSize: 11, fontWeight: '600', textTransform: 'capitalize' }}>
                    {d}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={styles.rowBetween}>
          <Text style={[styles.label, { color: theme.secondary }]}>Corners</Text>
          <View style={styles.pillRow}>
            {(['sharp', 'rounded', 'pill'] as const).map((r) => {
              const active = config.radius === r;
              return (
                <TouchableOpacity
                  key={r}
                  onPress={() => applyPatch({ radius: r })}
                  style={[
                    styles.modePill,
                    {
                      backgroundColor: active ? theme.primary : theme.surfaceSubtle,
                      borderColor: active ? theme.primary : theme.borderStrong,
                    },
                  ]}
                >
                  <Text style={{ color: active ? theme.primaryForeground : theme.secondary, fontSize: 11, fontWeight: '600', textTransform: 'capitalize' }}>
                    {r}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, marginBottom: 10 },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  resetText: { fontSize: 12, fontWeight: '600' },
  card: { padding: 16, borderWidth: 1, gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase' },
  pillRow: { flexDirection: 'row', gap: 6 },
  modePill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1 },
  presetRow: { gap: 8, paddingVertical: 2 },
  presetChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, gap: 6, minWidth: 104 },
  swatchPair: { flexDirection: 'row', gap: 4 },
  swatchDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1 },
  accentRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  accentDot: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  hexRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  hexInput: { flex: 1, height: 38, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, fontSize: 13 },
  applyBtn: { paddingHorizontal: 14, height: 38, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
});
