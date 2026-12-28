import { cloudinary } from '../config/cloudinary';
import { env } from '../config/env';

export type StorageType = 'avatar' | 'thumbnail' | 'resume';

interface StorageConfig {
  folder: string;
  resourceType: 'image' | 'raw';
  allowedFormats: string;
}

const STORAGE_TYPE_CONFIG: Record<StorageType, StorageConfig> = {
  avatar: {
    folder: 'portfolio/avatar',
    resourceType: 'image',
    allowedFormats: 'jpg,jpeg,png,webp',
  },
  thumbnail: {
    folder: 'portfolio/thumbnails',
    resourceType: 'image',
    allowedFormats: 'jpg,jpeg,png,webp',
  },
  resume: {
    folder: 'portfolio/resume',
    resourceType: 'raw',
    allowedFormats: 'pdf',
  },
};

export interface SignatureResponseData {
  timestamp: number;
  signature: string;
  apiKey: string;
  cloudName: string;
  folder: string;
  allowedFormats: string;
  resourceType: 'image' | 'raw';
  uploadUrl: string;
}

export function generateUploadSignature(type: StorageType): SignatureResponseData {
  const config = STORAGE_TYPE_CONFIG[type];
  const timestamp = Math.floor(Date.now() / 1000);

  const paramsToSign = {
    timestamp,
    folder: config.folder,
    allowed_formats: config.allowedFormats,
  };

  const signature = cloudinary.utils.api_sign_request(
    paramsToSign,
    env.CLOUDINARY_API_SECRET
  );

  const uploadUrl = `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/${config.resourceType}/upload`;

  return {
    timestamp,
    signature,
    apiKey: env.CLOUDINARY_API_KEY,
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    folder: config.folder,
    allowedFormats: config.allowedFormats,
    resourceType: config.resourceType,
    uploadUrl,
  };
}
