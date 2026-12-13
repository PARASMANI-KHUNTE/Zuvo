import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Href, Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { SocketProvider } from '../context/SocketContext';
import { ZuvoThemeProvider, useZuvoTheme } from '../context/ThemeContext';
import { WorkspaceProvider } from '../context/WorkspaceContext';
import { ToastProvider } from '../context/ToastContext';
import { ErrorBoundary } from '../components/ErrorBoundary';
import * as SplashScreen from 'expo-splash-screen';

// Keep the splash screen visible while we fetch resources
SplashScreen.preventAutoHideAsync();

export const unstable_settings = {
  anchor: 'index',
};

function RootLayoutNav() {
  const { user, isLoading } = useAuth();
  const { theme } = useZuvoTheme();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === 'auth';
    const inOnboarding = inAuthGroup && (segments[1] as string) === 'onboarding';
    const inVerifyEmail = inAuthGroup && (segments[1] as string) === 'verify-email';

    if (!user && !inAuthGroup && segments[0] !== undefined) {
      router.replace('/auth/login');
    } else if (user && user.hasSetUsername === false && !inOnboarding && !inVerifyEmail) {
      router.replace('/auth/onboarding' as Href);
    } else if (user && user.hasSetUsername !== false && inAuthGroup && !inVerifyEmail) {
      router.replace('/(tabs)');
    }
  }, [user, isLoading, segments, router]);

  return (
    <ThemeProvider value={theme.mode === 'light' ? DefaultTheme : DarkTheme}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="auth/login" options={{ animation: 'fade' }} />
        <Stack.Screen name="auth/register" options={{ animation: 'fade' }} />
        <Stack.Screen name="auth/callback" options={{ animation: 'none' }} />
        <Stack.Screen name="auth/onboarding" options={{ animation: 'fade' }} />
        <Stack.Screen name="auth/forgot-password" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="auth/reset-password" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="auth/verify-email" options={{ animation: 'fade' }} />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="compose" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="notifications" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="messages" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="post/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="post/edit/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="profile/[username]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="settings" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="saved" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="admin" options={{ animation: 'slide_from_right' }} />
      </Stack>
      <StatusBar style={theme.mode === 'light' ? 'dark' : 'light'} />
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <ToastProvider>
          <AuthProvider>
            <ZuvoThemeProvider>
              <WorkspaceProvider>
                <SocketProvider>
                  <RootLayoutNav />
                </SocketProvider>
              </WorkspaceProvider>
            </ZuvoThemeProvider>
          </AuthProvider>
        </ToastProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
