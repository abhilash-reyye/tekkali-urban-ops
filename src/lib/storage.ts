import { supabase, STORAGE_BUCKETS } from './supabase';

export type EvidenceBucket =
  | typeof STORAGE_BUCKETS.reportEvidence
  | typeof STORAGE_BUCKETS.inspectionEvidence
  | typeof STORAGE_BUCKETS.completionProof;

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export interface UploadResult {
  fileName: string;
  previewDataUrl: string;
  storagePath?: string;
  mode: 'demo_inline' | 'supabase_storage';
}

export function validateEvidenceFile(file: File): string | null {
  if (!ALLOWED_TYPES.has(file.type)) {
    return 'Unsupported file type. Please upload a JPEG, PNG, or WEBP image.';
  }
  if (file.size > MAX_BYTES) {
    return 'Image exceeds 5 MB limit. Please select a smaller photograph.';
  }
  return null;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to read image preview.'));
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Validates and uploads an evidence photograph.
 * In Connected Mode (with signed-in Supabase session), stores it in the requested private
 * Storage bucket and returns the storage path. In Demonstration Mode, returns an inline preview.
 */
export async function uploadEvidencePhoto(
  file: File,
  bucket: EvidenceBucket,
  folderPrefix: string
): Promise<UploadResult> {
  const err = validateEvidenceFile(file);
  if (err) throw new Error(err);

  const previewDataUrl = await readFileAsDataUrl(file);

  if (!supabase) {
    return {
      fileName: file.name,
      previewDataUrl,
      mode: 'demo_inline',
    };
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${folderPrefix}/${Date.now()}_${safeName}`;
  const { error } = await supabase.storage.from(bucket).upload(storagePath, file, {
    contentType: file.type,
    upsert: false,
  });

  if (error) {
    throw new Error(`Upload failed: ${error.message}`);
  }

  return {
    fileName: file.name,
    previewDataUrl,
    storagePath,
    mode: 'supabase_storage',
  };
}
