import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, StyleSheet, TouchableOpacity, KeyboardAvoidingView, Platform, ActivityIndicator, Alert } from 'react-native';
import { useRouter, Href, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../../context/AuthContext';
import { ZuvoTheme } from '@/constants/theme';
import api from '../../utils/api';
import { GATEWAY_URL } from '../../utils/config';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { Ionicons } from '@expo/vector-icons';

WebBrowser.maybeCompleteAuthSession();

export default function LoginScreen() {
    const router = useRouter();
    const { login } = useAuth();
    const { token, error } = useLocalSearchParams();

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [twoFactorCode, setTwoFactorCode] = useState('');
    const [requiresTwoFactor, setRequiresTwoFactor] = useState(false);
    const [loading, setLoading] = useState(false);
    const [googleLoading, setGoogleLoading] = useState(false);

    useEffect(() => {
        if (error) {
            Alert.alert('Google Sign-In Failed', 'There was an error authenticating with Google.');
        }
    }, [token, error]);

    const handleLogin = async () => {
        if (!email || !password) {
            Alert.alert('Error', 'Please enter both email and password.');
            return;
        }

        setLoading(true);
        try {
            // Send login request to the gateway
            const response = await api.post('/api/v1/auth/login', {
                email,
                password,
                ...(twoFactorCode.trim() ? { twoFactorCode: twoFactorCode.trim() } : {}),
            });

            if (response.data?.twoFactorRequired) {
                setRequiresTwoFactor(true);
                Alert.alert('2FA Required', response.data?.message || 'Enter your 6-digit authenticator code.');
                return;
            }

            // Backend returns the token as 'accessToken'
            const backendToken = response.data.accessToken;

            if (backendToken) {
                await login(backendToken, response.data.user, response.data.refreshToken);
                router.replace('/(tabs)' as Href);
            } else {
                throw new Error("No token received from backend");
            }
        } catch (error: any) {
            const msg = error.response?.data?.message || error.message || 'An error occurred during login.';
            Alert.alert('Login Failed', msg);
        } finally {
            setLoading(false);
        }
    };

    const handleGoogleLogin = async () => {
        setGoogleLoading(true);
        try {
            // Dynamically creates the correct redirect URL:
            // - Expo Go: exp://192.168.1.4:8081/--/auth/callback
            // - Standalone: zuvomobile://auth/callback
            const redirectUrl = Linking.createURL('/auth/callback');

            // Pass the redirect_uri so the backend knows where to send the token back
            const authUrl = `${GATEWAY_URL}/api/v1/auth/google?mobile=true&redirect_uri=${encodeURIComponent(redirectUrl)}`;

            const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);

            // Fallback: handle token if deep linking didn't trigger callback route
            if (result.type === 'success' && (result as any).url) {
                const { queryParams } = Linking.parse((result as any).url);
                if (queryParams?.token) {
                    await login(
                        queryParams.token as string,
                        undefined,
                        typeof queryParams.refreshToken === 'string' ? queryParams.refreshToken : undefined
                    );
                    router.replace('/(tabs)' as Href);
                } else if (queryParams?.error) {
                    Alert.alert('Google Sign-In Failed', 'Could not authenticate with Google.');
                }
            }
        } catch (error) {
            console.error('Google login error:', error);
            Alert.alert('Error', 'Failed to open Google Sign-In.');
        } finally {
            setGoogleLoading(false);
        }
    };

    return (
        <KeyboardAvoidingView
            style={styles.container}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
            <StatusBar style="light" />
            <View style={styles.content}>
                <Text style={styles.title}>Welcome Back</Text>
                <Text style={styles.subtitle}>Sign in to continue to Zuvo</Text>

                <View style={styles.inputContainer}>
                    <Text style={styles.label}>Email Address</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="john@example.com"
                        placeholderTextColor={ZuvoTheme.muted}
                        autoCapitalize="none"
                        keyboardType="email-address"
                        value={email}
                        onChangeText={setEmail}
                    />
                </View>

                <View style={styles.inputContainer}>
                    <Text style={styles.label}>Password</Text>
                    <TextInput
                        style={styles.input}
                        placeholder="••••••••"
                        placeholderTextColor={ZuvoTheme.muted}
                        secureTextEntry
                        value={password}
                        onChangeText={setPassword}
                    />
                </View>

                {requiresTwoFactor ? (
                    <View style={styles.inputContainer}>
                        <Text style={styles.label}>Authenticator Code (2FA)</Text>
                        <TextInput
                            style={styles.input}
                            placeholder="6-digit code"
                            placeholderTextColor={ZuvoTheme.muted}
                            keyboardType="number-pad"
                            maxLength={6}
                            value={twoFactorCode}
                            onChangeText={(t) => setTwoFactorCode(t.replace(/\D/g, '').slice(0, 6))}
                        />
                    </View>
                ) : null}

                <TouchableOpacity
                    style={{ alignSelf: 'flex-end', marginBottom: 16 }}
                    onPress={() => router.push('/auth/forgot-password' as Href)}
                >
                    <Text style={{ color: '#A1A1AA', fontSize: 13, fontWeight: '600' }}>Forgot Password?</Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={styles.button}
                    onPress={handleLogin}
                    disabled={loading || googleLoading}
                >
                    {loading ? (
                        <ActivityIndicator color={ZuvoTheme.primaryForeground} />
                    ) : (
                        <Text style={styles.buttonText}>Sign In</Text>
                    )}
                </TouchableOpacity>

                <View style={styles.dividerContainer}>
                    <View style={styles.divider} />
                    <Text style={styles.dividerText}>OR</Text>
                    <View style={styles.divider} />
                </View>

                <TouchableOpacity
                    style={styles.googleButton}
                    onPress={handleGoogleLogin}
                    disabled={loading || googleLoading}
                >
                    {googleLoading ? (
                        <ActivityIndicator color={ZuvoTheme.primaryForeground} />
                    ) : (
                        <>
                            <Ionicons name="logo-google" size={20} color={ZuvoTheme.primaryForeground} style={styles.googleIcon} />
                            <Text style={styles.googleButtonText}>Continue with Google</Text>
                        </>
                    )}
                </TouchableOpacity>

                <View style={styles.footer}>
                    <Text style={styles.footerText}>Don&apos;t have an account? </Text>
                    <TouchableOpacity onPress={() => router.push('/auth/register' as Href)}>
                        <Text style={styles.footerLink}>Sign Up</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: ZuvoTheme.background,
    },
    content: {
        flex: 1,
        justifyContent: 'center',
        paddingHorizontal: 24,
    },
    title: {
        fontSize: 32,
        fontWeight: 'bold',
        color: ZuvoTheme.primary,
        marginBottom: 8,
    },
    subtitle: {
        fontSize: 16,
        color: ZuvoTheme.secondary,
        marginBottom: 40,
    },
    inputContainer: {
        marginBottom: 20,
    },
    label: {
        color: ZuvoTheme.accent,
        fontSize: 14,
        fontWeight: '600',
        marginBottom: 8,
    },
    input: {
        backgroundColor: ZuvoTheme.surfaceSubtle,
        borderRadius: 12,
        paddingHorizontal: 16,
        paddingVertical: 14,
        color: ZuvoTheme.primary,
        fontSize: 16,
        borderWidth: 1,
        borderColor: ZuvoTheme.borderStrong,
    },
    button: {
        backgroundColor: ZuvoTheme.primary,
        borderRadius: 12,
        paddingVertical: 16,
        alignItems: 'center',
        marginTop: 12,
        shadowColor: ZuvoTheme.primary,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
        elevation: 5,
    },
    buttonText: {
        color: ZuvoTheme.primaryForeground,
        fontSize: 16,
        fontWeight: 'bold',
    },
    dividerContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        marginVertical: 24,
    },
    divider: {
        flex: 1,
        height: 1,
        backgroundColor: ZuvoTheme.borderStrong,
    },
    dividerText: {
        color: ZuvoTheme.secondary,
        paddingHorizontal: 16,
        fontSize: 14,
        fontWeight: 'bold',
    },
    googleButton: {
        backgroundColor: ZuvoTheme.primary,
        borderRadius: 12,
        paddingVertical: 14,
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 12,
    },
    googleIcon: {
        marginRight: 10,
    },
    googleButtonText: {
        color: ZuvoTheme.primaryForeground,
        fontSize: 16,
        fontWeight: 'bold',
    },
    footer: {
        flexDirection: 'row',
        justifyContent: 'center',
        marginTop: 32,
    },
    footerText: {
        color: ZuvoTheme.secondary,
        fontSize: 14,
    },
    footerLink: {
        color: ZuvoTheme.primary,
        fontSize: 14,
        fontWeight: 'bold',
    },
});
