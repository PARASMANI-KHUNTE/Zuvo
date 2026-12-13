import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Href, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import api from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useZuvoTheme } from '../../context/ThemeContext';
import { BUILTIN_PRESETS, MODULE_MANIFEST, ModuleId } from '@/constants/workspace';
import { ZuvoTheme } from '@/constants/theme';

export default function OnboardingScreen() {
  const router = useRouter();
  const { user, refreshUser } = useAuth();
  const { updateWorkspace } = useWorkspace();
  const { theme } = useZuvoTheme();

  const [step, setStep] = useState<1 | 2>(1);
  const [username, setUsername] = useState('');
  const [status, setStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('standard');
  const [selectedModules, setSelectedModules] = useState<ModuleId[]>([
    ...BUILTIN_PRESETS.standard.enabledModules,
  ]);
  const [showCustomToggles, setShowCustomToggles] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.hasSetUsername) {
      router.replace('/(tabs)' as Href);
    }
  }, [user, router]);

  useEffect(() => {
    const clean = username.trim().toLowerCase();
    if (!clean || clean.length < 3 || !/^[a-z0-9_]+$/.test(clean)) {
      setStatus('idle');
      return;
    }

    const timer = setTimeout(async () => {
      setStatus('checking');
      try {
        const res = await api.get(`/api/v1/auth/check-username/${clean}`);
        setStatus(res.data?.available ? 'available' : 'taken');
      } catch {
        setStatus('idle');
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [username]);

  const handlePickPreset = (presetId: string) => {
    const preset = BUILTIN_PRESETS[presetId];
    if (!preset) return;
    setSelectedPresetId(presetId);
    setSelectedModules([...preset.enabledModules]);
  };

  const handleToggleModule = (id: ModuleId) => {
    setSelectedPresetId('custom');
    setSelectedModules((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 1) return prev;
        return prev.filter((m) => m !== id);
      }
      return [...prev, id];
    });
  };

  const handleNextStep = () => {
    if (status !== 'available') return;
    setError(null);
    setStep(2);
  };

  const handleFinish = async (useStandardDefaults = false) => {
    const clean = username.trim().toLowerCase();
    if (status !== 'available' || !clean) return;

    setLoading(true);
    setError(null);
    const finalPreset = useStandardDefaults ? 'standard' : selectedPresetId;
    const presetMeta = BUILTIN_PRESETS[finalPreset];
    const finalModules = useStandardDefaults
      ? BUILTIN_PRESETS.standard.enabledModules
      : selectedModules;
    const finalWidgets = presetMeta
      ? presetMeta.homeWidgets
      : {
          storyBar: finalModules.includes('stories'),
          notesStrip: finalModules.includes('notes'),
          forYouFeed: finalModules.includes('feed'),
          trendingTags: finalModules.includes('explore'),
          nearbyListings: finalModules.includes('marketplace'),
        };

    try {
      await api.put('/api/v1/auth/profile', {
        username: clean,
        hasSetUsername: true,
      });
      await updateWorkspace({
        activePresetId: finalPreset,
        enabledModules: [...finalModules],
        pinnedNav: presetMeta ? [...presetMeta.pinnedNav] : finalModules.slice(0, 4),
        homeWidgets: finalWidgets,
        onboardingCompletedModules: true,
      });
      await refreshUser();
      router.replace('/(tabs)' as Href);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to finish setup. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <StatusBar style={theme.mode === 'light' ? 'dark' : 'light'} />
      <ScrollView contentContainerStyle={styles.scrollWrap} showsVerticalScrollIndicator={false}>
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.stepTag, { color: theme.secondary }]}>Step {step} of 2</Text>

          {step === 1 ? (
            <>
              <View style={[styles.iconWrap, { backgroundColor: theme.surfaceElevated }]}>
                <Ionicons name="sparkles" size={28} color={theme.primary} />
              </View>
              <Text style={[styles.title, { color: theme.primary }]}>Claim Your Handle</Text>
              <Text style={[styles.subtitle, { color: theme.secondary }]}>
                Welcome to Zuvo{user?.name ? `, ${user.name}` : ''}. Choose a unique username, then pick the modules you want on your screen.
              </Text>

              {error ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <View style={[styles.inputRow, { backgroundColor: theme.surfaceSubtle, borderColor: theme.borderStrong }]}>
                <Text style={[styles.at, { color: theme.secondary }]}>@</Text>
                <TextInput
                  style={[styles.input, { color: theme.primary }]}
                  placeholder="username"
                  placeholderTextColor={theme.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={username}
                  onChangeText={(t) => setUsername(t.replace(/[^a-zA-Z0-9_]/g, ''))}
                />
                {status === 'checking' && <ActivityIndicator size="small" color={theme.secondary} />}
                {status === 'available' && <Ionicons name="checkmark-circle" size={20} color={theme.success} />}
                {status === 'taken' && <Ionicons name="close-circle" size={20} color={theme.danger} />}
              </View>

              {status === 'available' && <Text style={styles.availableText}>Username is available</Text>}
              {status === 'taken' && <Text style={styles.takenText}>Username is already taken</Text>}

              <TouchableOpacity
                style={[styles.button, { backgroundColor: theme.primary }, status !== 'available' && styles.buttonDisabled]}
                disabled={status !== 'available'}
                onPress={handleNextStep}>
                <Text style={[styles.buttonText, { color: theme.primaryForeground }]}>Next: Customize Modules</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={[styles.title, { color: theme.primary }]}>Choose Your Zuvo</Text>
              <Text style={[styles.subtitle, { color: theme.secondary }]}>
                Pick a preset or toggle only the modules you want. Changeable anytime in Settings.
              </Text>

              {error ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <View style={{ gap: 8, marginBottom: 14 }}>
                {Object.values(BUILTIN_PRESETS).map((preset) => {
                  const active = selectedPresetId === preset.id;
                  return (
                    <TouchableOpacity
                      key={preset.id}
                      onPress={() => handlePickPreset(preset.id)}
                      style={[
                        styles.presetCard,
                        {
                          backgroundColor: active ? theme.surfaceElevated : theme.surfaceSubtle,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}>
                      <View style={styles.rowBetween}>
                        <Text style={{ color: theme.primary, fontSize: 13, fontWeight: '700' }}>{preset.name}</Text>
                        {active && <Ionicons name="checkmark-circle" size={18} color={theme.success} />}
                      </View>
                      <Text style={{ color: theme.secondary, fontSize: 11, marginTop: 2 }}>{preset.description}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TouchableOpacity
                onPress={() => setShowCustomToggles((p) => !p)}
                style={{ marginBottom: 12 }}>
                <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '700', textAlign: 'center' }}>
                  {showCustomToggles
                    ? 'Hide Individual Modules'
                    : `Fine-tune Individual Modules (${selectedModules.length} selected)`}
                </Text>
              </TouchableOpacity>

              {showCustomToggles && (
                <View style={{ gap: 8, marginBottom: 16 }}>
                  {MODULE_MANIFEST.map((mod) => {
                    const active = selectedModules.includes(mod.id);
                    return (
                      <View key={mod.id} style={styles.rowBetween}>
                        <View style={{ flex: 1, paddingRight: 10 }}>
                          <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '600' }}>{mod.label}</Text>
                          <Text style={{ color: theme.secondary, fontSize: 10 }}>{mod.description}</Text>
                        </View>
                        <Switch
                          value={active}
                          onValueChange={() => handleToggleModule(mod.id)}
                          trackColor={{ false: theme.surfaceElevated, true: theme.primary }}
                          thumbColor={active ? theme.primaryForeground : theme.secondary}
                        />
                      </View>
                    );
                  })}
                </View>
              )}

              <TouchableOpacity
                style={[styles.button, { backgroundColor: theme.primary }, loading && styles.buttonDisabled]}
                disabled={loading}
                onPress={() => handleFinish(false)}>
                {loading ? (
                  <ActivityIndicator color={theme.primaryForeground} />
                ) : (
                  <Text style={[styles.buttonText, { color: theme.primaryForeground }]}>
                    Launch Zuvo as @{username.trim().toLowerCase()}
                  </Text>
                )}
              </TouchableOpacity>

              <View style={[styles.rowBetween, { marginTop: 14 }]}>
                <TouchableOpacity onPress={() => setStep(1)} disabled={loading}>
                  <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '600' }}>Back</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => handleFinish(true)} disabled={loading}>
                  <Text style={{ color: theme.secondary, fontSize: 12, fontWeight: '600' }}>Skip (Use Standard)</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: ZuvoTheme.background,
  },
  scrollWrap: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: ZuvoTheme.surface,
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
  },
  stepTag: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
    textAlign: 'center',
    marginBottom: 12,
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 20,
  },
  errorBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderColor: 'rgba(239, 68, 68, 0.3)',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  errorText: {
    color: ZuvoTheme.danger,
    fontSize: 12,
    textAlign: 'center',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    height: 54,
    marginBottom: 8,
  },
  at: {
    fontSize: 18,
    fontWeight: '600',
    marginRight: 6,
  },
  input: {
    flex: 1,
    fontSize: 16,
    fontWeight: '500',
  },
  availableText: {
    color: ZuvoTheme.success,
    fontSize: 12,
    marginBottom: 16,
  },
  takenText: {
    color: ZuvoTheme.danger,
    fontSize: 12,
    marginBottom: 16,
  },
  presetCard: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  button: {
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
