import { z } from 'zod';

const objectIdRegex = /^[a-fA-F0-9]{24}$/;

export const documentIdParamSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid document ID'),
  }),
});
