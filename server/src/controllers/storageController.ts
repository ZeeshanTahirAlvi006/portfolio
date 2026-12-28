import { Request, Response } from 'express';
import { generateUploadSignature, StorageType } from '../services/storageService';

export function getSignature(req: Request, res: Response): void {
  const type = req.body.type as StorageType;
  const signatureData = generateUploadSignature(type);

  res.status(200).json({
    success: true,
    data: signatureData,
  });
}
