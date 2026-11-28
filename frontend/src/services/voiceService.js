import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { AudioModule } from 'expo-audio';
import * as Speech from 'expo-speech';

let cachedSpeechRecPkg;

/**
 * Lazily load expo-speech-recognition only when the native module exists (or on web).
 * Prevents crashes in environments without custom native speech modules (e.g. standard Expo Go).
 */
export function getSpeechRecognitionModule() {
  if (cachedSpeechRecPkg !== undefined) {
    return cachedSpeechRecPkg;
  }

  if (Platform.OS === 'web') {
    try {
      const mod = require('expo-speech-recognition');
      cachedSpeechRecPkg = mod.ExpoSpeechRecognitionModule || null;
      return cachedSpeechRecPkg;
    } catch {
      cachedSpeechRecPkg = null;
      return null;
    }
  }

  const nativePresent = requireOptionalNativeModule('ExpoSpeechRecognition');
  if (!nativePresent) {
    cachedSpeechRecPkg = null;
    return null;
  }

  try {
    const mod = require('expo-speech-recognition');
    cachedSpeechRecPkg = mod.ExpoSpeechRecognitionModule || null;
  } catch {
    cachedSpeechRecPkg = null;
  }
  return cachedSpeechRecPkg;
}

export function getLocaleForLanguage(langCode) {
  return langCode === 'hi' ? 'hi-IN' : 'en-US';
}

export function stripMarkdownForSpeech(text = '') {
  return String(text)
    .replace(/```[\s\S]*?```/g, ' Code snippet omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/#{1,6}\s+/g, '')
    .replace(/^[-*•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function mapSpeechError(errorCode, rawMessage) {
  switch (errorCode) {
    case 'not-allowed':
      return 'Microphone or speech permission was denied. Enable it in Android settings to use voice input.';
    case 'no-speech':
    case 'speech-timeout':
      return 'No speech was detected. Tap the microphone and speak clearly.';
    case 'language-not-supported':
      return 'This language pack is not installed on your device speech engine.';
    case 'network':
      return 'Speech recognition needs a network connection on this device or an offline language pack.';
    case 'audio-capture':
      return 'Unable to access the microphone. Make sure no other app is using it.';
    case 'busy':
      return 'Speech recognizer is busy right now. Wait a moment and try again.';
    case 'aborted':
      return '';
    default:
      return rawMessage || 'Speech recognition encountered an error.';
  }
}

/**
 * Request microphone/speech permission only when the user invokes voice input.
 */
export async function requestVoicePermissions() {
  const speechMod = getSpeechRecognitionModule();
  if (speechMod?.requestPermissionsAsync) {
    const res = await speechMod.requestPermissionsAsync();
    return {
      granted: Boolean(res?.granted),
      status: res?.status || 'denied',
      canAskAgain: res?.canAskAgain ?? true,
    };
  }

  const audioRes = await AudioModule.requestRecordingPermissionsAsync();
  return {
    granted: Boolean(audioRes?.granted),
    status: audioRes?.status || 'denied',
    canAskAgain: audioRes?.canAskAgain ?? true,
  };
}

/**
 * Check on-device STT and TTS capabilities for English and Hindi.
 */
export async function inspectDeviceVoiceCapabilities(languageCode = 'en') {
  const targetPrefix = languageCode === 'hi' ? 'hi' : 'en';
  const speechMod = getSpeechRecognitionModule();

  let sttAvailable = false;
  let sttLanguageSupported = false;
  let sttNotice = '';

  if (!speechMod) {
    sttAvailable = false;
    sttLanguageSupported = false;
    sttNotice =
      Platform.OS === 'web'
        ? 'Browser Web Speech API is unavailable in this browser.'
        : 'On-device speech recognition requires an EAS Android build (not bundled in standard Expo Go). You can still edit/send text and play AI speech.';
  } else {
    try {
      sttAvailable =
        typeof speechMod.isRecognitionAvailable === 'function'
          ? Boolean(speechMod.isRecognitionAvailable())
          : true;
    } catch {
      sttAvailable = false;
    }

    if (!sttAvailable) {
      sttNotice = 'Speech recognition service is unavailable on this device.';
    } else if (typeof speechMod.getSupportedLocales === 'function') {
      try {
        const res = await speechMod.getSupportedLocales({});
        const locales = [
          ...(res?.locales || []),
          ...(res?.installedLocales || []),
        ].map((l) => String(l).toLowerCase());
        sttLanguageSupported =
          locales.length === 0 ||
          locales.some((l) => l.startsWith(targetPrefix));
        if (!sttLanguageSupported) {
          sttNotice =
            languageCode === 'hi'
              ? 'Hindi (hi-IN) speech recognition is not installed on this device. Switch to English or install the Google Hindi speech pack.'
              : 'English speech recognition locale is unavailable on this device.';
        }
      } catch {
        sttLanguageSupported = true;
      }
    } else {
      sttLanguageSupported = true;
    }
  }

  let ttsAvailable = true;
  let ttsLanguageSupported = false;
  let ttsNotice = '';

  try {
    const voices = await Speech.getAvailableVoicesAsync();
    if (!voices || voices.length === 0) {
      ttsLanguageSupported = true; // Some Android builds return empty list until spoken
    } else {
      ttsLanguageSupported = voices.some((v) =>
        String(v.language || '').toLowerCase().startsWith(targetPrefix)
      );
      if (!ttsLanguageSupported) {
        ttsNotice =
          languageCode === 'hi'
            ? 'No Hindi (hi-IN) TTS voice was reported by this device. Playback may fall back or require installing Google Text-to-Speech Hindi voice data.'
            : 'No English TTS voice was reported by this device.';
      }
    }
  } catch {
    ttsAvailable = false;
    ttsNotice = 'Device Text-to-Speech engine is unavailable.';
  }

  return {
    sttAvailable,
    sttLanguageSupported,
    sttNotice,
    ttsAvailable,
    ttsLanguageSupported,
    ttsNotice,
  };
}

/**
 * Subscribe to native speech recognition events safely (no-op when module is absent).
 */
export function attachSpeechListeners({
  onStart,
  onEnd,
  onResult,
  onError,
}) {
  const speechMod = getSpeechRecognitionModule();
  if (!speechMod?.addListener) {
    return () => {};
  }

  const subs = [
    speechMod.addListener('start', () => onStart?.()),
    speechMod.addListener('end', () => onEnd?.()),
    speechMod.addListener('result', (event) => onResult?.(event)),
    speechMod.addListener('error', (event) => onError?.(event)),
  ];

  return () => {
    subs.forEach((sub) => {
      try {
        sub?.remove?.();
      } catch {
        // Ignore cleanup errors
      }
    });
  };
}

export function startSpeechRecognition(languageCode = 'en') {
  const speechMod = getSpeechRecognitionModule();
  if (!speechMod) {
    throw new Error(
      'Speech-to-text native module is not available in this runtime. Type or edit your message below.'
    );
  }

  speechMod.start({
    lang: getLocaleForLanguage(languageCode),
    interimResults: true,
    continuous: false,
    maxAlternatives: 1,
  });
}

export function stopSpeechRecognition() {
  const speechMod = getSpeechRecognitionModule();
  try {
    speechMod?.stop?.();
  } catch {
    // Ignore stop errors if already idle
  }
}

export function abortSpeechRecognition() {
  const speechMod = getSpeechRecognitionModule();
  try {
    speechMod?.abort?.();
  } catch {
    // Ignore abort errors
  }
}

/**
 * Speak AI response aloud via device-native TTS without making any AI API calls.
 */
export async function speakResponseText({
  text,
  languageCode = 'en',
  onStart,
  onDone,
  onStopped,
  onError,
}) {
  const cleanText = stripMarkdownForSpeech(text);
  if (!cleanText) {
    onError?.('Nothing to read aloud.');
    return;
  }

  await stopSpeakingResponse();

  Speech.speak(cleanText, {
    language: getLocaleForLanguage(languageCode),
    rate: 0.98,
    pitch: 1.0,
    onStart,
    onDone,
    onStopped,
    onError: (err) => onError?.(err?.message || 'Speech playback failed.'),
  });
}

export async function stopSpeakingResponse() {
  try {
    await Speech.stop();
  } catch {
    // Ignore stop errors
  }
}
