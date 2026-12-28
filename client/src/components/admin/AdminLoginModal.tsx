import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { X, Lock, AlertCircle, Loader2 } from 'lucide-react';

interface AdminLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const AdminLoginModal: React.FC<AdminLoginModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { login } = useAuth();
  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await login(username, password);
      onSuccess();
    } catch (err: any) {
      setError(err.message || 'Authentication failed. Please verify credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div
        className="relative w-full max-w-md rounded-2xl border border-neutral-800 bg-neutral-950 p-6 sm:p-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-5 right-5 rounded-full border border-neutral-800 p-1.5 text-neutral-400 hover:bg-neutral-900 hover:text-white transition-colors"
          title="Close modal"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2 mb-2 font-mono text-body text-neutral-400">
          <Lock className="h-3.5 w-3.5 text-white" />
          <span>PORTFOLIO_CMS_AUTH</span>
        </div>

        <h3 className="text-heading font-bold text-white mb-2">Administrator Console</h3>
        <p className="text-body text-neutral-400 mb-6">
          Access the content management system to edit profile details, upload assets, and manage projects.
        </p>

        {error && (
          <div className="mb-4 flex items-center gap-2 rounded border border-rose-900/60 bg-rose-950/30 p-3 text-body text-rose-300 font-mono">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block font-mono text-body text-neutral-400 mb-1">
              Admin Username
            </label>
            <input
              type="text"
              required
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. admin"
              className="w-full rounded border border-neutral-800 bg-neutral-900 px-3.5 py-2 font-mono text-body text-white placeholder-neutral-600 focus:border-neutral-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-mono text-body text-neutral-400 mb-1">
              Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full rounded border border-neutral-800 bg-neutral-900 px-3.5 py-2 font-mono text-body text-white placeholder-neutral-600 focus:border-neutral-500 focus:outline-none"
            />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded bg-white py-2.5 font-semibold text-body text-black hover:bg-neutral-200 transition-colors disabled:opacity-50"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-black" />
                  <span>Verifying Credentials...</span>
                </>
              ) : (
                <span>Authenticate Session</span>
              )}
            </button>
          </div>

          <p className="font-mono text-body text-center text-neutral-600">
            Protected by 5 req/15m limiter & constant-time bcrypt verification.
          </p>
        </form>
      </div>
    </div>
  );
};
