import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Href, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import api from '../../utils/api';
import { ZuvoTheme } from '@/constants/theme';

export default function VerifyEmailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string }>();
  const token = typeof params.token === 'string' ? params.token : '';

  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Verifying your email...');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('No verification token found. Please open the link from your email.');
      return;
    }

    const verify = async () => {
      try {
        const res = await api.get(`/api/v1/auth/verify-email?token=${encodeURIComponent(token)}`);
        setMessage(res.data?.message || 'Email verified successfully!');
        setStatus('success');
      } catch (err: any) {
        setMessage(err.response?.data?.message || 'Verification failed. The link may have expired.');
        setStatus('error');
      }
    };

    verify();
  }, [token]);

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <View style={styles.card}>
        {status === 'loading' && (
          <>
            <ActivityIndicator size="large" color={ZuvoTheme.primary} />
            <Text style={styles.title}>Verifying Email</Text>
            <Text style={styles.subtitle}>{message}</Text>
          </>
        )}

        {status === 'success' && (
          <>
            <Ionicons name="checkmark-circle" size={56} color={ZuvoTheme.success} />
            <Text style={styles.title}>Email Verified!</Text>
            <Text style={styles.subtitle}>{message}</Text>
            <TouchableOpacity style={styles.button} onPress={() => router.replace('/auth/login' as Href)}>
              <Text style={styles.buttonText}>Sign In Now</Text>
            </TouchableOpacity>
          </>
        )}

        {status === 'error' && (
          <>
            <Ionicons name="close-circle" size={56} color={ZuvoTheme.danger} />
            <Text style={styles.title}>Verification Failed</Text>
            <Text style={styles.subtitle}>{message}</Text>
            <TouchableOpacity style={styles.button} onPress={() => router.replace('/auth/login' as Href)}>
              <Text style={styles.buttonText}>Back to Sign In</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </View>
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
    padding: 28,
    borderWidth: 1,
    borderColor: ZuvoTheme.border,
    alignItems: 'center',
    gap: 12,
  },
  title: {
    color: ZuvoTheme.primary,
    fontSize: 22,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  subtitle: {
    color: ZuvoTheme.secondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 8,
  },
  button: {
    backgroundColor: ZuvoTheme.primary,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    marginTop: 8,
  },
  buttonText: {
    color: ZuvoTheme.primaryForeground,
    fontWeight: '700',
    fontSize: 15,
  },
});
