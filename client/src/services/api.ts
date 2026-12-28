import {
  IProfile,
  IProject,
  AuthResponse,
  StorageSignatureData,
  IGithubShowcaseConfig,
  IAdminGithubReposResponse,
} from '../types';

const rawApiUrl = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, '');
const API_BASE = rawApiUrl
  ? rawApiUrl.endsWith('/api')
    ? rawApiUrl
    : `${rawApiUrl}/api`
  : '/api';

function getAuthToken(): string | null {
  return sessionStorage.getItem('admin_token');
}

async function request<T>(
  endpoint: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const { timeoutMs, signal: externalSignal, ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers || {});

  // Send Authorization ONLY for admin routes to keep public GET non-preflighted per README/prompt.md
  if (endpoint.startsWith('/admin')) {
    const token = getAuthToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  if (fetchOptions.body && typeof fetchOptions.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const useTimeout = typeof timeoutMs === 'number' && timeoutMs > 0;
  const controller = useTimeout ? new AbortController() : null;
  let timeoutId: number | null = null;
  let timedOut = false;

  const onExternalAbort = () => {
    controller?.abort(externalSignal?.reason);
  };

  if (controller) {
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort(externalSignal.reason);
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }
    timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${endpoint}`, {
      ...fetchOptions,
      headers,
      signal: controller ? controller.signal : externalSignal,
    });
  } catch (err) {
    if (timedOut) {
      throw new Error('Request timed out while loading portfolio profile.');
    }
    throw err;
  } finally {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
    }
    if (controller && externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }

  const contentType = response.headers.get('content-type');
  let data: any = null;
  if (contentType && contentType.includes('application/json')) {
    data = await response.json();
  } else {
    const text = await response.text();
    data = { success: false, message: text || `HTTP ${response.status} ${response.statusText}` };
  }

  if (!response.ok) {
    if (response.status === 401 && endpoint.startsWith('/admin')) {
      sessionStorage.removeItem('admin_token');
      window.dispatchEvent(new Event('auth_expired'));
    }
    throw new Error(data.message || `Request failed with status ${response.status}`);
  }

  return data;
}

export const api = {
  // Public
  async getHealth(): Promise<{ success: boolean; status: string; uptime: number }> {
    return request('/health');
  },

  async getProfile(): Promise<{ success: boolean; data: IProfile }> {
    return request('/profile', { cache: 'no-store', timeoutMs: 18000 });
  },

  async getProjects(): Promise<{ success: boolean; data: IProject[] }> {
    return request('/projects', { cache: 'no-store' });
  },

  async getTopProject(): Promise<{ success: boolean; data: IProject }> {
    return request('/projects/top', { cache: 'no-store' });
  },

  async getProjectBySlug(slug: string): Promise<{ success: boolean; data: IProject }> {
    return request(`/projects/${encodeURIComponent(slug)}`);
  },

  // Auth
  async login(credentials: { username: string; password: string }): Promise<AuthResponse> {
    return request('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
  },

  async logout(): Promise<{ success: boolean; message: string }> {
    return request('/auth/logout', { method: 'POST' });
  },

  async verify(): Promise<{ success: boolean; authenticated: boolean; username: string }> {
    return request('/auth/verify', {
      headers: {
        Authorization: `Bearer ${getAuthToken()}`,
      },
    });
  },

  // Admin
  async upsertProfile(data: Partial<IProfile>): Promise<{ success: boolean; data: IProfile }> {
    return request('/admin/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async createProject(data: Partial<IProject>): Promise<{ success: boolean; data: IProject }> {
    return request('/admin/projects', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updateProject(id: string, data: Partial<IProject>): Promise<{ success: boolean; data: IProject }> {
    return request(`/admin/projects/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async deleteProject(id: string): Promise<{ success: boolean; message: string }> {
    return request(`/admin/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  async getStorageSignature(type: 'avatar' | 'thumbnail' | 'resume'): Promise<{
    success: boolean;
    data: StorageSignatureData;
  }> {
    return request('/admin/storage/signature', {
      method: 'POST',
      body: JSON.stringify({ type }),
    });
  },

  async getAdminGithubRepos(): Promise<{
    success: boolean;
    data: IAdminGithubReposResponse;
  }> {
    return request('/admin/github/repos');
  },

  async updateGithubConfig(data: IGithubShowcaseConfig): Promise<{
    success: boolean;
    data: IAdminGithubReposResponse;
  }> {
    return request('/admin/github/config', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async syncGithubRepos(): Promise<{
    success: boolean;
    data: IAdminGithubReposResponse;
  }> {
    return request('/admin/github/sync', {
      method: 'POST',
    });
  },

  // Direct to Cloudinary Uploader
  async uploadDirectToCloudinary(
    file: File,
    signature: StorageSignatureData,
    onProgress?: (percent: number) => void
  ): Promise<string> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('api_key', signature.apiKey);
    formData.append('timestamp', String(signature.timestamp));
    formData.append('signature', signature.signature);
    formData.append('folder', signature.folder);
    formData.append('allowed_formats', signature.allowedFormats);

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', signature.uploadUrl);

      if (xhr.upload && onProgress) {
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            const percent = Math.round((e.loaded / e.total) * 100);
            onProgress(percent);
          }
        };
      }

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          const response = JSON.parse(xhr.responseText);
          resolve(response.secure_url);
        } else {
          try {
            const errResponse = JSON.parse(xhr.responseText);
            reject(new Error(errResponse.error?.message || 'Cloudinary upload failed'));
          } catch {
            reject(new Error(`Upload failed with status ${xhr.status}`));
          }
        }
      };

      xhr.onerror = () => reject(new Error('Network error during upload'));
      xhr.send(formData);
    });
  },
};
