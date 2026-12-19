import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Href, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import api from '../../utils/api';
import { ZuvoTheme } from '@/constants/theme';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    const cleanOtp = otp.replace(/\D/g, '');
    const strongPassword = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(newPassword);
    if (!email.trim() || cleanOtp.length !== 6 || !strongPassword) {
      setError('Enter your email, 6-digit OTP, and an 8+ character password with uppercase, lowercase, and a number.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      await api.post('/api/v1/auth/reset-password', {
        email: email.trim(),
        otp: cleanOtp,
        newPassword,
      });
      Alert.alert('Password Reset', 'Your password has been updated. Please sign in.', [
        { text: 'OK', onPress: () => router.replace('/auth/login' as Href) },
      ]);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Invalid or expired OTP. Please try again.');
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
          <Text style={styles.backText}>Back</Text>
        </TouchableOpacity>

        <Text style={styles.title}>Reset Password</Text>
        <Text style={styles.subtitle}>Enter the 6-digit OTP sent to your email and your new password.</Text>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <TextInput
          style={styles.input}
          placeholder="Email"
          placeholderTextColor={ZuvoTheme.muted}
          keyboardType="email-address"
          autoCapitalize="none"
          value={email}
          onChangeText={setEmail}
        />

        <TextInput
          style={styles.input}
          placeholder="6-digit OTP"
          placeholderTextColor={ZuvoTheme.muted}
          keyboardType="number-pad"
          maxLength={6}
          value={otp}
          onChangeText={(t) => setOtp(t.replace(/\D/g, ''))}
        />

        <TextInput
          style={styles.input}
          placeholder="New Password (min 8 chars)"
          placeholderTextColor={ZuvoTheme.muted}
          secureTextEntry
          value={newPassword}
          onChangeText={setNewPassword}
        />

        <TouchableOpacity style={styles.button} onPress={handleSubmit} disabled={loading}>
          {loading ? (
            <ActivityIndicator color={ZuvoTheme.primaryForeground} />
          ) : (
            <Text style={styles.buttonText}>Update Password</Text>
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
    marginBottom: 14,
  },
  button: {
    backgroundColor: ZuvoTheme.primary,
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  buttonText: {
    color: ZuvoTheme.primaryForeground,
    fontWeight: '700',
    fontSize: 16,
  },
});
