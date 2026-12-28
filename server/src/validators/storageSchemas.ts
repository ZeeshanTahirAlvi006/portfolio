import { z } from 'zod';

export const storageSignatureSchema = z
  .object({
    type: z.enum(['avatar', 'thumbnail', 'resume'], {
      errorMap: () => ({ message: 'Type must be one of "avatar", "thumbnail", or "resume"' }),
    }),
  })
  .strict();

export type StorageSignatureInput = z.infer<typeof storageSignatureSchema>;
