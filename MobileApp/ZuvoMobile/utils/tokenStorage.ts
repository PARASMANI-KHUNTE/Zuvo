import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export const ACCESS_TOKEN_KEY = 'auth_token';
export const REFRESH_TOKEN_KEY = 'refresh_token';

// SecureStore is only available on native platforms. Web falls back to
// AsyncStorage (localStorage) because the module has no web implementation.
const useSecureStore = Platform.OS !== 'web';

const secureGet = async (key: string): Promise<string | null> => {
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
};

const secureSet = async (key: string, value: string): Promise<boolean> => {
  try {
    await SecureStore.setItemAsync(key, value);
    return true;
  } catch {
    return false;
  }
};

const secureRemove = async (key: string): Promise<void> => {
  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    // Ignore: the caller will still clear the AsyncStorage fallback.
  }
};

/**
 * Read a token from the secure store. Tokens written by older builds live in
 * AsyncStorage, so native reads migrate them into SecureStore on first access.
 */
export const getToken = async (key: string): Promise<string | null> => {
  if (!useSecureStore) {
    return AsyncStorage.getItem(key);
  }

  const secureValue = await secureGet(key);
  if (secureValue) return secureValue;

  const legacyValue = await AsyncStorage.getItem(key);
  if (legacyValue) {
    const migrated = await secureSet(key, legacyValue);
    if (migrated) await AsyncStorage.removeItem(key);
    return legacyValue;
  }

  return null;
};

export const setToken = async (key: string, value: string): Promise<void> => {
  if (useSecureStore && (await secureSet(key, value))) {
    return;
  }
  await AsyncStorage.setItem(key, value);
};

export const removeToken = async (key: string): Promise<void> => {
  if (useSecureStore) {
    await secureRemove(key);
  }
  await AsyncStorage.removeItem(key);
};

export const getAccessToken = () => getToken(ACCESS_TOKEN_KEY);
export const getRefreshToken = () => getToken(REFRESH_TOKEN_KEY);

export const storeSessionTokens = async (accessToken: string, refreshToken?: string) => {
  await setToken(ACCESS_TOKEN_KEY, accessToken);
  if (refreshToken) {
    await setToken(REFRESH_TOKEN_KEY, refreshToken);
  } else {
    await removeToken(REFRESH_TOKEN_KEY);
  }
};

export const clearSessionTokens = async () => {
  await Promise.all([removeToken(ACCESS_TOKEN_KEY), removeToken(REFRESH_TOKEN_KEY)]);
};
