import { Router } from 'express';
import * as chatController from '../controllers/chatController.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { createApiRateLimiter, dailyQuotaMiddleware } from '../middleware/rateLimiter.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createChatSchema,
  updateChatSchema,
  chatIdParamSchema,
  sendMessageSchema,
} from '../validators/chatValidator.js';

const router = Router();
const chatRateLimiter = createApiRateLimiter({ windowMs: 60_000, max: 30, prefix: 'rl:chat:' });

router.use(requireAuth);

router.get('/', asyncHandler(chatController.listChats));
router.post('/', validate(createChatSchema), asyncHandler(chatController.createChat));
router.get('/:id', validate(chatIdParamSchema), asyncHandler(chatController.getChat));
router.patch('/:id', validate(updateChatSchema), asyncHandler(chatController.updateChat));
router.delete('/:id', validate(chatIdParamSchema), asyncHandler(chatController.deleteChat));
router.post(
  '/:id/messages',
  chatRateLimiter,
  validate(sendMessageSchema),
  dailyQuotaMiddleware,
  asyncHandler(chatController.streamMessage)
);

export default router;
