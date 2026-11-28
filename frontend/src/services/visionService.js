import { Platform } from 'react-native';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { getDefaultApiUrl } from '../config/api';

const VISION_TIMEOUT_MS = 35000;
const MAX_UPLOAD_DIMENSION = 1024;
const JPEG_QUALITY = 0.72;
const MAX_CLIENT_BYTES = 4 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif'];

/**
 * Validate extension/mime and compress+resize the image before upload to control cost & bandwidth.
 */
export async function prepareImageForUpload(asset) {
  if (!asset?.uri) {
    throw new Error('No image URI provided.');
  }

  const mime = (asset.mimeType || '').toLowerCase();
  const uriLower = asset.uri.toLowerCase();
  const looksValidMime = !mime || mime.startsWith('image/');
  const hasKnownExt =
    uriLower.startsWith('data:image/') ||
    uriLower.startsWith('blob:') ||
    uriLower.startsWith('content://') ||
    ALLOWED_EXTENSIONS.some((ext) => uriLower.includes(ext));

  if (!looksValidMime || (!mime && !hasKnownExt)) {
    throw new Error('Unsupported file type. Please choose a JPEG, PNG, or WebP image.');
  }

  const actions = [];
  if (asset.width && asset.width > MAX_UPLOAD_DIMENSION) {
    actions.push({ resize: { width: MAX_UPLOAD_DIMENSION } });
  }

  try {
    const manipulated = await manipulateAsync(asset.uri, actions, {
      compress: JPEG_QUALITY,
      format: SaveFormat.JPEG,
    });
    return {
      uri: manipulated.uri,
      width: manipulated.width,
      height: manipulated.height,
      mimeType: 'image/jpeg',
      fileName: 'mirror_scan.jpg',
    };
  } catch {
    if (asset.fileSize && asset.fileSize > MAX_CLIENT_BYTES) {
      throw new Error('Selected image exceeds the 4 MB upload limit.');
    }
    return {
      uri: asset.uri,
      width: asset.width || null,
      height: asset.height || null,
      mimeType: mime && mime.startsWith('image/') ? mime : 'image/jpeg',
      fileName: asset.fileName || 'mirror_scan.jpg',
    };
  }
}

async function parseErrorResponse(response) {
  const payload = await response.json().catch(() => null);
  const detail = payload?.detail;
  if (typeof detail === 'string') return detail;
  if (detail?.message) return detail.message;
  if (payload?.message) return payload.message;
  return `Server error (HTTP ${response.status})`;
}

/**
 * Upload an image explicitly to FastAPI /vision/analyze for Gemini Vision processing.
 */
export async function analyzeVisionImage({
  baseUrl = getDefaultApiUrl(),
  image,
  mode = 'Object',
  language = 'en',
  prompt = '',
}) {
  const normalizedUrl = baseUrl.trim().replace(/\/+$/, '');
  const formData = new FormData();

  if (Platform.OS === 'web') {
    const blobResp = await fetch(image.uri);
    const blob = await blobResp.blob();
    if (blob.size > MAX_CLIENT_BYTES) {
      throw new Error('Compressed image still exceeds the 4 MB upload limit.');
    }
    formData.append('image', blob, image.fileName || 'mirror_scan.jpg');
  } else {
    formData.append('image', {
      uri: image.uri,
      name: image.fileName || 'mirror_scan.jpg',
      type: image.mimeType || 'image/jpeg',
    });
  }

  formData.append('mode', mode);
  formData.append('language', language);
  formData.append('prompt', prompt.trim());

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), VISION_TIMEOUT_MS);

  try {
    const response = await fetch(`${normalizedUrl}/vision/analyze`, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: formData,
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(await parseErrorResponse(response));
    }

    const data = await response.json();
    return data.scan;
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('Analysis timed out. Please check your connection and retry.');
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Ask a follow-up question on an existing scan stored in SQLite.
 */
export async function askVisionFollowUp({
  baseUrl = getDefaultApiUrl(),
  scanId,
  question,
  language = 'en',
}) {
  const normalizedUrl = baseUrl.trim().replace(/\/+$/, '');
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), VISION_TIMEOUT_MS);

  try {
    const response = await fetch(
      `${normalizedUrl}/vision/scans/${scanId}/follow-up`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ question, language }),
        signal: controller.signal,
      }
    );

    if (!response.ok) {
      throw new Error(await parseErrorResponse(response));
    }

    const data = await response.json();
    return data.followup;
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('Follow-up request timed out. Please try again.');
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Load persisted vision scan history from SQLite via FastAPI.
 */
export async function fetchVisionScans({
  baseUrl = getDefaultApiUrl(),
  mode,
  savedOnly = false,
} = {}) {
  const normalizedUrl = baseUrl.trim().replace(/\/+$/, '');
  const params = new URLSearchParams();
  if (mode && mode !== 'All') params.set('mode', mode);
  if (savedOnly) params.set('saved_only', 'true');
  const qs = params.toString();

  const response = await fetch(
    `${normalizedUrl}/vision/scans${qs ? `?${qs}` : ''}`,
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
    }
  );
  if (!response.ok) {
    throw new Error(await parseErrorResponse(response));
  }
  const data = await response.json();
  return data.scans || [];
}

/**
 * Toggle or update saved flag for a scan in SQLite.
 */
export async function toggleVisionScanSave({
  baseUrl = getDefaultApiUrl(),
  scanId,
  isSaved,
}) {
  const normalizedUrl = baseUrl.trim().replace(/\/+$/, '');
  const response = await fetch(`${normalizedUrl}/vision/scans/${scanId}/save`, {
    method: 'PATCH',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(isSaved === undefined ? {} : { is_saved: isSaved }),
  });
  if (!response.ok) {
    throw new Error(await parseErrorResponse(response));
  }
  const data = await response.json();
  return data.scan;
}

/**
 * Delete a scan record from SQLite.
 */
export async function deleteVisionScan({
  baseUrl = getDefaultApiUrl(),
  scanId,
}) {
  const normalizedUrl = baseUrl.trim().replace(/\/+$/, '');
  const response = await fetch(`${normalizedUrl}/vision/scans/${scanId}`, {
    method: 'DELETE',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(await parseErrorResponse(response));
  }
  return response.json();
}
