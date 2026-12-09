import { z } from 'zod';

const objectIdRegex = /^[a-fA-F0-9]{24}$/;

export const createChatSchema = z.object({
  body: z.object({
    title: z.string().trim().min(1).max(120).optional(),
    documentIds: z
      .array(z.string().regex(objectIdRegex, 'Invalid document ID'))
      .max(20)
      .optional()
      .default([]),
  }),
});

export const updateChatSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid chat ID'),
  }),
  body: z.object({
    title: z.string().trim().min(1).max(120).optional(),
    documentIds: z
      .array(z.string().regex(objectIdRegex, 'Invalid document ID'))
      .max(20)
      .optional(),
  }),
});

export const chatIdParamSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid chat ID'),
  }),
});

export const sendMessageSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid chat ID'),
  }),
  body: z.object({
    question: z
      .string()
      .trim()
      .min(1, 'Question cannot be empty')
      .max(2000, 'Question cannot exceed 2000 characters'),
    topK: z.coerce.number().int().min(1).max(15).optional(),
  }),
});
