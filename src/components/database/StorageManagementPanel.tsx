import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  File as FileIcon,
  FolderPlus,
  HardDrive,
  Lock,
  RefreshCw,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import {
  createLiveBucket,
  deleteLiveBucketFile,
  fetchLiveBucketFiles,
  fetchLiveBuckets,
  uploadLiveBucketFile,
} from '../../services/storageService';
import type { StorageBucket, StorageFileItem } from '../../types';
import { Modal } from '../ui/Modal';

interface StorageManagementPanelProps {
  supabaseConnected: boolean;
  fallbackBuckets: StorageBucket[];
  onOpenConnectModal: () => void;
}

export function StorageManagementPanel({
  supabaseConnected,
  fallbackBuckets,
  onOpenConnectModal,
}: StorageManagementPanelProps) {
  const [buckets, setBuckets] = useState<StorageBucket[]>(fallbackBuckets);
  const [selectedBucket, setSelectedBucket] = useState<string>(fallbackBuckets[0]?.name ?? '');
  const [files, setFiles] = useState<StorageFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [confirmDeleteName, setConfirmDeleteName] = useState<string | null>(null);

  const [createBucketOpen, setCreateBucketOpen] = useState(false);
  const [newBucketName, setNewBucketName] = useState('');
  const [newBucketPublic, setNewBucketPublic] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadBuckets = async () => {
    if (!supabaseConnected) {
      setBuckets(fallbackBuckets);
      return;
    }
    setLoading(true);
    setStorageError(null);
    try {
      const res = await fetchLiveBuckets();
      if (!res.ok) {
        setStorageError(res.error || 'Failed to load storage buckets.');
        return;
      }
      setBuckets(res.buckets);
      if (res.buckets[0] && !res.buckets.some((b) => b.name === selectedBucket)) {
        setSelectedBucket(res.buckets[0].name);
      }
    } finally {
      setLoading(false);
    }
  };

  const loadFiles = async (bucketName: string) => {
    if (!supabaseConnected || !bucketName) {
      setFiles([]);
      return;
    }
    setLoading(true);
    setStorageError(null);
    try {
      const res = await fetchLiveBucketFiles(bucketName);
      if (!res.ok) {
        setStorageError(res.error || 'Failed to list bucket objects.');
      } else {
        setFiles(res.files);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadBuckets();
  }, [supabaseConnected]);

  useEffect(() => {
    if (supabaseConnected && selectedBucket) {
      void loadFiles(selectedBucket);
    }
  }, [supabaseConnected, selectedBucket]);

  const handleCreateBucket = async (e: FormEvent) => {
    e.preventDefault();
    if (!newBucketName.trim()) return;
    setStorageError(null);
    const res = await createLiveBucket({ name: newBucketName.trim(), isPublic: newBucketPublic });
    if (!res.ok) {
      setStorageError(res.error || 'Failed to create bucket.');
      return;
    }
    setCreateBucketOpen(false);
    setNewBucketName('');
    await loadBuckets();
  };

  const handleFileUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !selectedBucket) return;
    if (!supabaseConnected) {
      setStorageError('Connect Supabase Storage before uploading files.');
      return;
    }

    const file = fileList[0];
    setLoading(true);
    setStorageError(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const res = String(reader.result || '');
          resolve(res.includes(',') ? res.split(',')[1] : res);
        };
        reader.onerror = () => reject(new Error('Failed to read local file.'));
        reader.readAsDataURL(file);
      });

      const res = await uploadLiveBucketFile({
        bucket: selectedBucket,
        fileName: file.name,
        contentBase64: base64,
        mimeType: file.type || 'application/octet-stream',
      });
      if (!res.ok) {
        setStorageError(res.error || 'Failed to upload file.');
        return;
      }
      await loadFiles(selectedBucket);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteFile = async (fileName: string) => {
    if (!selectedBucket) return;
    setStorageError(null);
    const res = await deleteLiveBucketFile(selectedBucket, fileName, true);
    if (!res.ok) {
      setStorageError(res.error || 'Failed to delete file.');
      return;
    }
    setConfirmDeleteName(null);
    await loadFiles(selectedBucket);
  };

  const activeBucketObj = buckets.find((b) => b.name === selectedBucket);
  const totalBytes = files.reduce((sum, f) => sum + (f.sizeBytes || 0), 0);

  return (
    <div className="space-y-5">
      {!supabaseConnected && (
        <div className="p-4 rounded-2xl card-glass-purple flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-[#DDD6FE]">
            <HardDrive className="w-4 h-4 text-[#42B9FF] shrink-0" aria-hidden="true" />
            <span>
              <strong className="text-white font-medium">Supabase Storage: Not Configured.</strong>{' '}
              Add <span className="font-mono text-[#42B9FF]">SUPABASE_URL</span> and{' '}
              <span className="font-mono text-[#42B9FF]">SUPABASE_SERVICE_ROLE_KEY</span> in{' '}
              <span className="font-medium">Settings &gt; Secrets</span> to upload, browse, or
              delete live files.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenConnectModal}
            className="px-3 py-1.5 text-xs font-medium text-[#DDD6FE] rounded-xl border border-white/15 hover:bg-white/5 shrink-0 transition-colors"
          >
            Setup Instructions
          </button>
        </div>
      )}

      {storageError && (
        <div className="p-3 rounded-xl bg-[#8257FF]/12 border border-[#C4B5FD]/35 text-xs text-[#DDD6FE]">
          {storageError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Buckets List */}
        <div className="lg:col-span-4 rounded-2xl card-glass-purple p-4 space-y-3 self-start">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-medium text-[#DDD6FE]">Storage Buckets ({buckets.length})</h3>
            <button
              type="button"
              disabled={!supabaseConnected}
              onClick={() => setCreateBucketOpen(true)}
              title={supabaseConnected ? 'Create bucket' : 'Connect Supabase to create buckets'}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#DDD6FE] bg-[#080817] border border-white/10 hover:border-[#8257FF]/45 rounded-lg disabled:opacity-40 transition-colors"
            >
              <FolderPlus className="w-3 h-3" aria-hidden="true" />
              <span>New Bucket</span>
            </button>
          </div>

          <div className="space-y-2">
            {buckets.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedBucket(b.name)}
                className={`w-full text-left p-3 rounded-xl border transition-all ${
                  selectedBucket === b.name
                    ? 'bg-[#8257FF]/15 border-[#8257FF]/50 text-white shadow-[0_0_20px_rgba(130,87,255,0.18)]'
                    : 'bg-[#080817]/80 border-white/10 text-[#DDD6FE] hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-medium truncate">{b.name}</span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#B6A8D9] shrink-0">
                    {b.visibility === 'Public' ? (
                      <Unlock className="w-3 h-3 text-[#42B9FF]" aria-hidden="true" />
                    ) : (
                      <Lock className="w-3 h-3 text-[#C4B5FD]" aria-hidden="true" />
                    )}
                    {b.visibility}
                  </span>
                </div>
                <div className="mt-1.5 text-[11px] text-[#B6A8D9]/75 truncate">
                  {b.allowedMime} · {b.sizeLabel}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Bucket Browser */}
        <div className="lg:col-span-8 rounded-2xl card-glass-purple overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-mono text-sm font-medium text-white">
                {activeBucketObj ? activeBucketObj.name : 'Select a bucket'}
              </h3>
              <p className="text-[11px] text-[#B6A8D9] mt-0.5">
                {activeBucketObj
                  ? `Access: ${activeBucketObj.visibility} · Usage: ${(totalBytes / 1024).toFixed(1)} KB`
                  : 'No bucket selected'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files)}
              />
              {supabaseConnected && (
                <button
                  type="button"
                  onClick={() => loadFiles(selectedBucket)}
                  disabled={loading}
                  aria-label="Refresh files"
                  className="p-1.5 text-[#B6A8D9] hover:text-white rounded-lg border border-white/10 hover:bg-white/5 transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                </button>
              )}
              <button
                type="button"
                disabled={!supabaseConnected || !selectedBucket || loading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white rounded-xl btn-purple-gradient disabled:opacity-40"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Upload File</span>
              </button>
            </div>
          </div>

          {!supabaseConnected ? (
            <div className="p-10 text-center text-xs text-[#B6A8D9] space-y-2">
              <p className="text-[#DDD6FE] font-medium">Bucket File Browser Requires Supabase</p>
              <p>
                Configure <span className="font-mono text-[#42B9FF]">SUPABASE_URL</span> and{' '}
                <span className="font-mono text-[#42B9FF]">SUPABASE_SERVICE_ROLE_KEY</span> to upload and browse
                real objects.
              </p>
            </div>
          ) : files.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#B6A8D9]">
              No objects uploaded to <span className="font-mono">{selectedBucket}</span> yet.
            </div>
          ) : (
            <div className="divide-y divide-white/10">
              {files.map((file) => (
                <div
                  key={file.name}
                  className="px-5 py-3 flex items-center justify-between gap-3 text-xs hover:bg-white/[0.02] transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileIcon className="w-4 h-4 text-[#42B9FF] shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="font-mono text-[#DDD6FE] truncate">{file.name}</div>
                      <div className="text-[11px] text-[#B6A8D9]/75">
                        {file.mimeType} · {(file.sizeBytes / 1024).toFixed(1)} KB
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {confirmDeleteName === file.name ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDeleteFile(file.name)}
                          className="px-2 py-1 text-[11px] bg-[#8257FF] hover:bg-[#936DFF] text-white rounded-lg transition-colors"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteName(null)}
                          className="text-[11px] text-[#B6A8D9] hover:text-white"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteName(file.name)}
                        aria-label={`Delete ${file.name}`}
                        className="p-1 text-[#B6A8D9]/75 hover:text-[#C4B5FD] transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Create Bucket Modal */}
      <Modal
        open={createBucketOpen}
        onClose={() => setCreateBucketOpen(false)}
        title="Create Storage Bucket"
        subtitle="Creates a live bucket in Supabase Storage with a 5 MB per-object cap."
      >
        <form onSubmit={handleCreateBucket} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#DDD6FE] mb-1.5">Bucket Name</label>
            <input
              type="text"
              required
              value={newBucketName}
              onChange={(e) => setNewBucketName(e.target.value)}
              placeholder="e.g., product-images"
              className="w-full px-3.5 py-2 text-sm font-mono rounded-xl bg-[#080817] border border-white/10 text-white focus:outline-none focus:border-[#8257FF]"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-[#DDD6FE] cursor-pointer">
            <input
              type="checkbox"
              checked={newBucketPublic}
              onChange={(e) => setNewBucketPublic(e.target.checked)}
              className="accent-[#8257FF]"
            />
            <span>Public read access (disable for private RLS-protected objects)</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateBucketOpen(false)}
              className="px-4 py-2 text-xs text-[#DDD6FE] rounded-xl border border-white/10 hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white rounded-xl btn-purple-gradient"
            >
              Create Bucket
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
