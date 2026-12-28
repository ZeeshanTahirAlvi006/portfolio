import React, { useState } from 'react';
import { api } from '../../services/api';
import { Upload, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';

interface CloudinaryUploaderProps {
  type: 'avatar' | 'thumbnail' | 'resume';
  currentUrl?: string;
  onUploadSuccess: (url: string) => void;
  label: string;
}

export const CloudinaryUploader: React.FC<CloudinaryUploaderProps> = ({
  type,
  currentUrl,
  onUploadSuccess,
  label,
}) => {
  const [uploading, setUploading] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setUploading(true);
    setProgress(0);

    try {
      // 1. Request signed parameters from Express backend
      const sigRes = await api.getStorageSignature(type);

      // 2. Direct binary upload to Cloudinary CDN (zero file bytes in Express)
      const secureUrl = await api.uploadDirectToCloudinary(file, sigRes.data, (percent) => {
        setProgress(percent);
      });

      onUploadSuccess(secureUrl);
    } catch (err: any) {
      console.error('Direct upload error:', err);
      setError(err.message || 'Direct upload to Cloudinary failed');
    } finally {
      setUploading(false);
      setProgress(0);
    }
  };

  return (
    <div className="space-y-2">
      <label className="block font-mono text-body text-neutral-400 font-medium">
        {label} (Direct Cloudinary Upload)
      </label>

      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
        {/* Upload Button */}
        <label className="relative flex items-center gap-2 rounded border border-neutral-700 bg-neutral-900 px-4 py-2 font-mono text-body text-white hover:bg-neutral-800 transition-colors cursor-pointer">
          {uploading ? (
            <Loader2 className="h-4 w-4 animate-spin text-neutral-400" />
          ) : (
            <Upload className="h-4 w-4 text-neutral-400" />
          )}
          <span>{uploading ? `Uploading ${progress}%` : `Choose ${type}`}</span>
          <input
            type="file"
            className="hidden"
            accept={type === 'resume' ? '.pdf' : 'image/jpeg,image/png,image/webp'}
            onChange={handleFileChange}
            disabled={uploading}
          />
        </label>

        {/* Current URL preview / status */}
        {currentUrl && (
          <div className="flex items-center gap-1.5 text-body font-mono text-neutral-400 truncate max-w-xs">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <a
              href={currentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="truncate hover:underline text-neutral-300"
            >
              {currentUrl}
            </a>
          </div>
        )}
      </div>

      {/* Progress Bar */}
      {uploading && (
        <div className="w-full bg-neutral-900 rounded-full h-1.5 overflow-hidden">
          <div
            className="bg-white h-full transition-all duration-150"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      {/* Error Message */}
      {error && (
        <div className="flex items-center gap-1.5 text-body text-rose-400 font-mono">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {type === 'resume' && (
        <p className="text-body font-mono text-neutral-500">
          Note: If opening the PDF link returns a 401 ACL error, enable{' '}
          <span className="text-neutral-400">"Allow delivery of PDF and ZIP files"</span> in your Cloudinary Console under Settings &gt; Security.
        </p>
      )}
    </div>
  );
};
