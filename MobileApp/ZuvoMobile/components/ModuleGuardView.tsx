import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Href, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ModuleId } from '@/constants/workspace';
import { useWorkspace } from '@/context/WorkspaceContext';
import { useZuvoTheme } from '@/context/ThemeContext';
import { useToast } from '@/context/ToastContext';

export function ModuleGuardView({
  moduleId,
  title,
  description,
}: {
  moduleId: ModuleId;
  title?: string;
  description?: string;
}) {
  const router = useRouter();
  const { manifest, toggleModule } = useWorkspace();
  const { theme } = useZuvoTheme();
  const { showToast } = useToast();
  const [enabling, setEnabling] = useState(false);

  const meta = manifest.find((m) => m.id === moduleId);
  const label = title || meta?.label || 'Module';
  const desc = description || meta?.description || 'This feature is currently disabled in your workspace.';

  const handleEnable = async () => {
    setEnabling(true);
    try {
      await toggleModule(moduleId);
      showToast(`${label} enabled`, 'success');
    } catch {
      showToast(`Could not enable ${label}`, 'error');
    } finally {
      setEnabling(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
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
        <View style={[styles.iconWrap, { backgroundColor: theme.surfaceSubtle, borderColor: theme.borderStrong }]}>
          <Ionicons name="lock-closed-outline" size={24} color={theme.secondary} />
        </View>
        <Text style={[styles.title, { color: theme.primary }]}>{label} is Disabled</Text>
        <Text style={[styles.desc, { color: theme.secondary }]}>{desc}</Text>

        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
          onPress={handleEnable}
          disabled={enabling}
        >
          {enabling ? (
            <ActivityIndicator color={theme.primaryForeground} />
          ) : (
            <Text style={[styles.primaryText, { color: theme.primaryForeground }]}>Enable {label}</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.secondaryBtn, { borderColor: theme.borderStrong }]}
          onPress={() => router.push('/settings' as Href)}
        >
          <Text style={[styles.secondaryText, { color: theme.primary }]}>Customize Workspace</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', padding: 24, borderWidth: 1, alignItems: 'center', gap: 12 },
  iconWrap: { width: 52, height: 52, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
  desc: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  primaryBtn: { width: '100%', paddingVertical: 13, borderRadius: 12, alignItems: 'center', marginTop: 6 },
  primaryText: { fontSize: 14, fontWeight: '700' },
  secondaryBtn: { width: '100%', paddingVertical: 12, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
  secondaryText: { fontSize: 13, fontWeight: '600' },
});
