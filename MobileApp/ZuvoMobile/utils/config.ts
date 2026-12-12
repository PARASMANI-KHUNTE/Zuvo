import { Platform } from 'react-native';

function getGatewayUrl(): string {
    const envUrl = process.env.EXPO_PUBLIC_API_URL;
    if (envUrl) {
        const normalized = envUrl.replace(/\/api\/v1\/?$/, '').replace(/\/+$/, '');
        if (Platform.OS === 'android') {
            return normalized.replace(/^(https?:\/\/)(?:localhost|127\.0\.0\.1)(:\d+)?$/i, '$110.0.2.2$2');
        }
        return normalized;
    }
    return Platform.OS === 'android' ? 'http://10.0.2.2:5000' : 'http://localhost:5000';
}

export const GATEWAY_URL = getGatewayUrl();
