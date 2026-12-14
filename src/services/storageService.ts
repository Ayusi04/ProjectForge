import type { StorageBucket, StorageFileItem } from '../types';

export async function fetchLiveBuckets(): Promise<{
  ok: boolean;
  buckets: StorageBucket[];
  error?: string;
  code?: string;
}> {
  try {
    const res = await fetch('/api/database/storage/buckets');
    const data = (await res.json().catch(() => ({}))) as {
      buckets?: StorageBucket[];
      error?: string;
      code?: string;
    };
    if (!res.ok) {
      return { ok: false, buckets: [], error: data.error, code: data.code };
    }
    return { ok: true, buckets: data.buckets ?? [] };
  } catch (err) {
    return {
      ok: false,
      buckets: [],
      error: err instanceof Error ? err.message : 'Failed to load storage buckets.',
    };
  }
}

export async function createLiveBucket(params: {
  name: string;
  isPublic: boolean;
}): Promise<{ ok: boolean; bucket?: StorageBucket; error?: string; code?: string }> {
  try {
    const res = await fetch('/api/database/storage/buckets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      bucket?: StorageBucket;
      error?: string;
      code?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'Failed to create storage bucket.', code: data.code };
    }
    return { ok: true, bucket: data.bucket };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error creating bucket.' };
  }
}

export async function fetchLiveBucketFiles(bucket: string): Promise<{
  ok: boolean;
  files: StorageFileItem[];
  error?: string;
  code?: string;
}> {
  try {
    const res = await fetch(`/api/database/storage/objects?bucket=${encodeURIComponent(bucket)}`);
    const data = (await res.json().catch(() => ({}))) as {
      files?: StorageFileItem[];
      error?: string;
      code?: string;
    };
    if (!res.ok) {
      return { ok: false, files: [], error: data.error, code: data.code };
    }
    return { ok: true, files: data.files ?? [] };
  } catch (err) {
    return { ok: false, files: [], error: err instanceof Error ? err.message : 'Failed to list files.' };
  }
}

export async function uploadLiveBucketFile(params: {
  bucket: string;
  fileName: string;
  contentBase64: string;
  mimeType: string;
}): Promise<{ ok: boolean; error?: string; code?: string }> {
  try {
    const res = await fetch('/api/database/storage/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      code?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'Upload failed.', code: data.code };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error uploading file.' };
  }
}

export async function deleteLiveBucketFile(
  bucket: string,
  fileName: string,
  approved: boolean
): Promise<{ ok: boolean; error?: string; code?: string }> {
  try {
    const res = await fetch('/api/database/storage/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bucket, fileName, approved }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      code?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'Delete failed.', code: data.code };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error deleting file.' };
  }
}
