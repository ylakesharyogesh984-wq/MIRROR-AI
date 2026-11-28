import { Platform } from 'react-native';

const PLACEHOLDER_MARKERS = ['your-mirror-ai-host', 'example.com', 'placeholder'];

function isLocalhostUrl(url) {
  return (
    url.includes('localhost') ||
    url.includes('127.0.0.1') ||
    url.includes('10.0.2.2')
  );
}

export function isValidConfiguredApiUrl(url) {
  const trimmed = (url || '').trim();
  if (!trimmed) return false;
  if (PLACEHOLDER_MARKERS.some((marker) => trimmed.includes(marker))) {
    return false;
  }
  if (!__DEV__ && isLocalhostUrl(trimmed)) {
    return false;
  }
  return __DEV__
    ? /^https?:\/\/.+/i.test(trimmed)
    : /^https:\/\/.+/i.test(trimmed);
}

/**
 * Resolve the backend base URL.
 * - Development builds allow localhost / Android emulator 10.0.2.2.
 * - Release / preview APK builds never fall back to localhost.
 */
export function getDefaultApiUrl() {
  const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim() || '';

  if (__DEV__) {
    if (!envUrl) {
      return Platform.OS === 'android'
        ? 'http://10.0.2.2:8000'
        : 'http://localhost:8000';
    }
    if (Platform.OS === 'android' && envUrl.includes('localhost')) {
      return envUrl.replace('localhost', '10.0.2.2').replace(/\/+$/, '');
    }
    return envUrl.replace(/\/+$/, '');
  }

  if (!isValidConfiguredApiUrl(envUrl)) {
    return '';
  }
  return envUrl.replace(/\/+$/, '');
}
