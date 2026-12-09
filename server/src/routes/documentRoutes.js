import { Router } from 'express';
import * as documentController from '../controllers/documentController.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { pdfUpload, validatePdfBuffer } from '../middleware/upload.js';
import { createApiRateLimiter } from '../middleware/rateLimiter.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { documentIdParamSchema } from '../validators/documentValidator.js';

const router = Router();
const uploadLimiter = createApiRateLimiter({ windowMs: 60_000, max: 15, prefix: 'rl:upload:' });

router.use(requireAuth);

router.get('/', asyncHandler(documentController.listDocuments));
router.post(
  '/upload',
  uploadLimiter,
  pdfUpload.single('file'),
  validatePdfBuffer,
  asyncHandler(documentController.uploadDocument)
);
router.get('/:id', validate(documentIdParamSchema), asyncHandler(documentController.getDocument));
router.delete('/:id', validate(documentIdParamSchema), asyncHandler(documentController.deleteDocument));

export default router;
