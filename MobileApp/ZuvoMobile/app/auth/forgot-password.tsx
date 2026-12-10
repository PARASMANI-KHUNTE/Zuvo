import React, { useState } from 'react';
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
import { ZuvoTheme } from '@/constants/theme';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const handleSubmit = async () => {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError('Please enter your email address.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      await api.post('/api/v1/auth/forgot-password', { email: cleanEmail });
      setSent(true);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to send OTP. Please try again.');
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
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={18} color={ZuvoTheme.secondary} />
          <Text style={styles.backText}>Back to login</Text>
        </TouchableOpacity>

        {!sent ? (
          <>
            <Text style={styles.title}>Forgot Password?</Text>
            <Text style={styles.subtitle}>
              Enter your email and we&apos;ll send a 6-digit OTP to reset your password.
            </Text>

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <TextInput
              style={styles.input}
              placeholder="name@example.com"
              placeholderTextColor={ZuvoTheme.muted}
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              onChangeText={setEmail}
            />

            <TouchableOpacity style={styles.button} onPress={handleSubmit} disabled={loading}>
              {loading ? (
                <ActivityIndicator color={ZuvoTheme.primaryForeground} />
              ) : (
                <Text style={styles.buttonText}>Send OTP</Text>
              )}
            </TouchableOpacity>
          </>
        ) : (
          <View style={styles.successWrap}>
            <Ionicons name="checkmark-circle" size={52} color={ZuvoTheme.success} />
            <Text style={styles.title}>OTP Sent!</Text>
            <Text style={styles.subtitle}>
              Check your inbox at {email.trim()} for the 6-digit reset code.
            </Text>
            <TouchableOpacity
              style={styles.button}
              onPress={() =>
                router.push(`/auth/reset-password?email=${encodeURIComponent(email.trim())}` as Href)
              }>
              <Text style={styles.buttonText}>Enter OTP & Reset</Text>
            </TouchableOpacity>
          </View>
        )}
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
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 16,
  },
  backText: {
    color: ZuvoTheme.secondary,
    fontSize: 14,
  },
  title: {
    color: ZuvoTheme.primary,
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  subtitle: {
    color: ZuvoTheme.secondary,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 20,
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
  input: {
    backgroundColor: ZuvoTheme.surfaceSubtle,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ZuvoTheme.borderStrong,
    paddingHorizontal: 16,
    height: 52,
    color: ZuvoTheme.primary,
    fontSize: 16,
    marginBottom: 16,
  },
  button: {
    backgroundColor: ZuvoTheme.primary,
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  buttonText: {
    color: ZuvoTheme.primaryForeground,
    fontWeight: '700',
    fontSize: 16,
  },
  successWrap: {
    alignItems: 'center',
    gap: 10,
  },
});
