import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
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
import { ZuvoTheme } from '@/constants/theme';

export default function OnboardingScreen() {
  const router = useRouter();
  const { user, refreshUser } = useAuth();
  const [username, setUsername] = useState('');
  const [status, setStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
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

  const handleSubmit = async () => {
    const clean = username.trim().toLowerCase();
    if (status !== 'available' || !clean) return;

    setLoading(true);
    setError(null);
    try {
      await api.put('/api/v1/auth/profile', {
        username: clean,
        hasSetUsername: true,
      });
      await refreshUser();
      router.replace('/(tabs)' as Href);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to set username. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <StatusBar style="light" />
      <View style={styles.card}>
        <View style={styles.iconWrap}>
          <Ionicons name="sparkles" size={28} color={ZuvoTheme.primary} />
        </View>
        <Text style={styles.title}>Final Step!</Text>
        <Text style={styles.subtitle}>
          Welcome to Zuvo{user?.name ? `, ${user.name}` : ''}. Choose a unique username (3+ chars, letters, numbers, underscores).
        </Text>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <View style={styles.inputRow}>
          <Text style={styles.at}>@</Text>
          <TextInput
            style={styles.input}
            placeholder="username"
            placeholderTextColor={ZuvoTheme.muted}
            autoCapitalize="none"
            autoCorrect={false}
            value={username}
            onChangeText={(t) => setUsername(t.replace(/[^a-zA-Z0-9_]/g, ''))}
          />
          {status === 'checking' && <ActivityIndicator size="small" color={ZuvoTheme.secondary} />}
          {status === 'available' && <Ionicons name="checkmark-circle" size={20} color={ZuvoTheme.success} />}
          {status === 'taken' && <Ionicons name="close-circle" size={20} color={ZuvoTheme.danger} />}
        </View>

        {status === 'available' && <Text style={styles.availableText}>Username is available</Text>}
        {status === 'taken' && <Text style={styles.takenText}>Username is already taken</Text>}

        <TouchableOpacity
          style={[styles.button, (status !== 'available' || loading) && styles.buttonDisabled]}
          disabled={status !== 'available' || loading}
          onPress={handleSubmit}>
          {loading ? (
            <ActivityIndicator color={ZuvoTheme.primaryForeground} />
          ) : (
            <Text style={styles.buttonText}>Continue to Zuvo</Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: ZuvoTheme.background,
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: ZuvoTheme.surface,
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: ZuvoTheme.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 16,
  },
  title: {
    color: ZuvoTheme.primary,
    fontSize: 26,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    color: ZuvoTheme.secondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  errorBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderColor: 'rgba(239, 68, 68, 0.3)',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  errorText: {
    color: ZuvoTheme.danger,
    fontSize: 13,
    textAlign: 'center',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ZuvoTheme.surfaceSubtle,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ZuvoTheme.borderStrong,
    paddingHorizontal: 14,
    height: 52,
    gap: 8,
  },
  at: {
    color: ZuvoTheme.secondary,
    fontSize: 16,
    fontWeight: '600',
  },
  input: {
    flex: 1,
    color: ZuvoTheme.primary,
    fontSize: 16,
  },
  availableText: {
    color: ZuvoTheme.success,
    fontSize: 12,
    marginTop: 8,
  },
  takenText: {
    color: ZuvoTheme.danger,
    fontSize: 12,
    marginTop: 8,
  },
  button: {
    backgroundColor: ZuvoTheme.primary,
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  buttonText: {
    color: ZuvoTheme.primaryForeground,
    fontWeight: '700',
    fontSize: 16,
  },
});
