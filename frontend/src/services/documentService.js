import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { getDefaultApiUrl } from '../config/api';
import { prepareImageForUpload } from './visionService';

const DOC_TIMEOUT_MS = 45000;
const MAX_DOC_BYTES = 10 * 1024 * 1024;

export function formatFileSize(bytes = 0) {
  if (!bytes || bytes <= 0) return 'Unknown size';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function classifyPickedAsset(asset) {
  const name = (asset?.name || asset?.fileName || 'document').trim();
  const mime = (asset?.mimeType || '').toLowerCase();
  const lower = name.toLowerCase();

  if (mime === 'application/pdf' || lower.endsWith('.pdf')) {
    return 'pdf';
  }
  if (
    mime.startsWith('text/') ||
    lower.endsWith('.txt') ||
    lower.endsWith('.md') ||
    lower.endsWith('.csv')
  ) {
    return 'txt';
  }
  if (
    mime.startsWith('image/') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.png') ||
    lower.endsWith('.webp')
  ) {
    return 'image';
  }
  return null;
}

async function readLocalTextFile(uri) {
  if (Platform.OS === 'web') {
    const resp = await fetch(uri);
    return resp.text();
  }
  const fileRef = new File(uri);
  return fileRef.text();
}

/**
 * Open Android/system document picker and prepare local preview metadata without calling AI.
 */
export async function pickDocumentForPreview() {
  const result = await DocumentPicker.getDocumentAsync({
    type: [
      'application/pdf',
      'text/plain',
      'text/markdown',
      'text/csv',
      'image/*',
    ],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets?.[0]) {
    return null;
  }

  const asset = result.assets[0];
  const kind = classifyPickedAsset(asset);
  if (!kind) {
    throw new Error(
      'Unsupported file type. Please choose a PDF, TXT/MD/CSV file, or document image.'
    );
  }

  const sizeBytes = asset.size || 0;
  if (sizeBytes > MAX_DOC_BYTES) {
    throw new Error('Selected document exceeds the 10 MB upload limit.');
  }

  if (kind === 'image') {
    const preparedImage = await prepareImageForUpload({
      uri: asset.uri,
      mimeType: asset.mimeType,
      fileName: asset.name,
      fileSize: asset.size,
    });
    return {
      kind: 'image',
      name: asset.name || 'document_photo.jpg',
      mimeType: preparedImage.mimeType,
      sizeBytes,
      uri: preparedImage.uri,
      previewText: '',
      extractedText: '',
      preparedImage,
    };
  }

  if (kind === 'txt') {
    const text = await readLocalTextFile(asset.uri);
    const trimmed = text.trim();
    if (!trimmed) {
      throw new Error('Selected text file is empty.');
    }
    return {
      kind: 'txt',
      name: asset.name || 'notes.txt',
      mimeType: asset.mimeType || 'text/plain',
      sizeBytes: sizeBytes || trimmed.length,
      uri: asset.uri,
      previewText: trimmed.slice(0, 700),
      extractedText: trimmed,
      preparedImage: null,
    };
  }

  return {
    kind: 'pdf',
    name: asset.name || 'document.pdf',
    mimeType: asset.mimeType || 'application/pdf',
    sizeBytes,
    uri: asset.uri,
    previewText: '',
    extractedText: '',
    preparedImage: null,
  };
}

/**
 * Preview a local PDF or text file using the native Android viewer where supported.
 */
export async function previewLocalDocumentFile(uri) {
  if (Platform.OS === 'web') {
    throw new Error('Native file preview is only available on mobile devices.');
  }
  const fileRef = new File(uri);
  const canPreview = await File.canPreview([fileRef]);
  if (!canPreview) {
    throw new Error('No compatible viewer available on this device for preview.');
  }
  await File.preview([fileRef]);
}

async function parseError(response) {
  const payload = await response.json().catch(() => null);
  const detail = payload?.detail;
  if (typeof detail === 'string') return detail;
  if (detail?.message) return detail.message;
  if (payload?.message) return payload.message;
  return `Server error (HTTP ${response.status})`;
}

function normalizeUrl(baseUrl = getDefaultApiUrl()) {
  return baseUrl.trim().replace(/\/+$/, '');
}

/**
 * Analyze a confirmed document (text-first for TXT, local pypdf for PDF, OCR for images).
 */
export async function analyzeDocument({
  baseUrl,
  pickedDoc,
  language = 'en',
  forceRefresh = false,
}) {
  const formData = new FormData();
  formData.append('file_name', pickedDoc.name);
  formData.append('mime_type', pickedDoc.mimeType);
  formData.append('file_size_bytes', String(pickedDoc.sizeBytes || 0));
  formData.append('language', language);
  formData.append('force_refresh', forceRefresh ? 'true' : 'false');

  if (pickedDoc.kind === 'txt' && pickedDoc.extractedText) {
    // Cost/bandwidth optimization: send locally extracted text instead of uploading raw file
    formData.append('extracted_text', pickedDoc.extractedText);
  } else if (Platform.OS === 'web') {
    const resp = await fetch(pickedDoc.uri);
    const blob = await resp.blob();
    formData.append('file', blob, pickedDoc.name);
  } else {
    formData.append('file', {
      uri: pickedDoc.uri,
      name: pickedDoc.name,
      type: pickedDoc.mimeType,
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DOC_TIMEOUT_MS);

  try {
    const response = await fetch(`${normalizeUrl(baseUrl)}/documents/analyze`, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: formData,
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(await parseError(response));
    }
    return await response.json();
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Document analysis timed out. Please retry.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function askDocumentQuestion({
  baseUrl,
  documentId,
  question,
  language = 'en',
}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DOC_TIMEOUT_MS);
  try {
    const response = await fetch(
      `${normalizeUrl(baseUrl)}/documents/${documentId}/ask`,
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
      throw new Error(await parseError(response));
    }
    const data = await response.json();
    return data.qa;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Question request timed out. Please retry.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchDocuments({ baseUrl } = {}) {
  const response = await fetch(`${normalizeUrl(baseUrl)}/documents`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  const data = await response.json();
  return data.documents || [];
}

export async function toggleDocumentSave({ baseUrl, documentId, isSaved }) {
  const response = await fetch(
    `${normalizeUrl(baseUrl)}/documents/${documentId}/save`,
    {
      method: 'PATCH',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(isSaved === undefined ? {} : { is_saved: isSaved }),
    }
  );
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  const data = await response.json();
  return data.document;
}

export async function deleteDocument({ baseUrl, documentId }) {
  const response = await fetch(
    `${normalizeUrl(baseUrl)}/documents/${documentId}`,
    {
      method: 'DELETE',
      headers: { Accept: 'application/json' },
    }
  );
  if (!response.ok) {
    throw new Error(await parseError(response));
  }
  return response.json();
}
