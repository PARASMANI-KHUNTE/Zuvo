import { useEffect } from 'react';
import { View, ActivityIndicator, Text, StyleSheet } from 'react-native';
import { useRouter, useLocalSearchParams, Href } from 'expo-router';
import { useAuth } from '../../context/AuthContext';
import { ZuvoTheme } from '@/constants/theme';

export default function AuthCallback() {
    const { token, refreshToken, error } = useLocalSearchParams();
    const { login } = useAuth();
    const router = useRouter();

    useEffect(() => {
        if (token && typeof token === 'string') {
            const refreshStr = typeof refreshToken === 'string' ? refreshToken : undefined;
            const handleLogin = async () => {
                try {
                    await login(token, undefined, refreshStr);
                    router.replace('/(tabs)' as Href);
                } catch {
                    router.replace('/auth/login' as Href);
                }
            };
            handleLogin();
            return;
        }
        if (error) {
            router.replace('/auth/login' as Href);
            return;
        }
        const fallback = setTimeout(() => {
            router.replace('/auth/login' as Href);
        }, 400);
        return () => clearTimeout(fallback);
    }, [token, refreshToken, error, login, router]);

    return (
        <View style={styles.container}>
            <ActivityIndicator size="large" color={ZuvoTheme.primary} />
            <Text style={styles.text}>Finalizing login...</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: ZuvoTheme.background,
        alignItems: 'center',
        justifyContent: 'center',
    },
    text: {
        marginTop: 20,
        color: ZuvoTheme.primary,
        fontSize: 16,
    }
});
