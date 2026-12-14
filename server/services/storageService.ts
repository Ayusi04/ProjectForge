import { getSupabaseAdminClient } from './supabaseService.ts';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function validateBucketName(name: string): string {
  const clean = name.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{1,61}[a-z0-9]$/.test(clean)) {
    throw Object.assign(
      new Error('Bucket name must be 3-63 characters using lowercase letters, numbers, hyphens, or underscores.'),
      { status: 400 }
    );
  }
  return clean;
}

function validateObjectPath(rawPath: string): string {
  const clean = rawPath.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean.includes('..') || clean.includes('\0')) {
    throw Object.assign(new Error('Invalid storage file path.'), { status: 400 });
  }
  return clean;
}

export async function listStorageBuckets() {
  const client = getSupabaseAdminClient();
  const { data, error } = await client.storage.listBuckets();
  if (error) {
    throw Object.assign(new Error(error.message), { status: 502 });
  }

  return (data ?? []).map((b) => ({
    id: b.id,
    name: b.name,
    visibility: b.public ? ('Public' as const) : ('Private' as const),
    objectCount: 0,
    sizeLabel: 'Live bucket',
    allowedMime: Array.isArray(b.allowed_mime_types) && b.allowed_mime_types.length > 0
      ? b.allowed_mime_types.join(', ')
      : 'All MIME types',
    maxFileSizeMb: typeof b.file_size_limit === 'number' ? Math.round(b.file_size_limit / (1024 * 1024)) : undefined,
  }));
}

export async function createStorageBucket(params: {
  name: string;
  isPublic: boolean;
  allowedMimeTypes?: string[];
}) {
  const bucketName = validateBucketName(params.name);
  const client = getSupabaseAdminClient();
  const { data, error } = await client.storage.createBucket(bucketName, {
    public: Boolean(params.isPublic),
    fileSizeLimit: MAX_UPLOAD_BYTES,
    allowedMimeTypes: params.allowedMimeTypes?.length ? params.allowedMimeTypes : undefined,
  });

  if (error) {
    throw Object.assign(new Error(error.message), { status: 400 });
  }

  return {
    id: data.name,
    name: data.name,
    visibility: params.isPublic ? ('Public' as const) : ('Private' as const),
    objectCount: 0,
    sizeLabel: '0 KB',
    allowedMime: params.allowedMimeTypes?.join(', ') || 'All MIME types',
  };
}

export async function listBucketObjects(bucket: string) {
  const safeBucket = validateBucketName(bucket);
  const client = getSupabaseAdminClient();
  const { data, error } = await client.storage.from(safeBucket).list('', {
    limit: 100,
    sortBy: { column: 'updated_at', order: 'desc' },
  });

  if (error) {
    throw Object.assign(new Error(error.message), { status: 400 });
  }

  return (data ?? [])
    .filter((item) => item.name !== '.emptyFolderPlaceholder')
    .map((item) => {
      const pub = client.storage.from(safeBucket).getPublicUrl(item.name);
      return {
        id: item.id ?? item.name,
        name: item.name,
        sizeBytes: Number((item.metadata as { size?: number } | null)?.size ?? 0),
        mimeType: String((item.metadata as { mimetype?: string } | null)?.mimetype ?? 'application/octet-stream'),
        updatedAt: item.updated_at ? item.updated_at.replace('T', ' ').slice(0, 19) : '',
        publicUrl: pub.data?.publicUrl ?? null,
      };
    });
}

export async function uploadBucketObject(params: {
  bucket: string;
  fileName: string;
  contentBase64: string;
  mimeType?: string;
}) {
  const safeBucket = validateBucketName(params.bucket);
  const safePath = validateObjectPath(params.fileName);
  const buffer = Buffer.from(params.contentBase64, 'base64');

  if (buffer.length === 0) {
    throw Object.assign(new Error('Uploaded file cannot be empty.'), { status: 400 });
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw Object.assign(new Error('File exceeds maximum 5 MB upload size.'), { status: 400 });
  }

  const client = getSupabaseAdminClient();
  const { error } = await client.storage.from(safeBucket).upload(safePath, buffer, {
    contentType: params.mimeType || 'application/octet-stream',
    upsert: true,
  });

  if (error) {
    throw Object.assign(new Error(error.message), { status: 400 });
  }

  return { uploaded: true, path: safePath, sizeBytes: buffer.length };
}

export async function deleteBucketObject(bucket: string, fileName: string, approved: boolean) {
  if (!approved) {
    throw Object.assign(new Error('Confirmation required before deleting a storage object.'), {
      code: 'DESTRUCTIVE_APPROVAL_REQUIRED',
      status: 409,
    });
  }
  const safeBucket = validateBucketName(bucket);
  const safePath = validateObjectPath(fileName);
  const client = getSupabaseAdminClient();
  const { error } = await client.storage.from(safeBucket).remove([safePath]);
  if (error) {
    throw Object.assign(new Error(error.message), { status: 400 });
  }
  return { deleted: true };
}
