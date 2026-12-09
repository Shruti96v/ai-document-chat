import mongoose from 'mongoose';

/**
 * Chat model represents a conversation thread owned by a user.
 * `documentIds` scopes the conversation to specific uploaded PDFs;
 * an empty array means "search across all of the user's ready documents".
 */
const chatSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
      default: 'New Chat',
    },
    documentIds: {
      type: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Document',
        },
      ],
      default: [],
    },
    lastMessageAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

chatSchema.index({ userId: 1, lastMessageAt: -1 });

export const Chat = mongoose.models.Chat || mongoose.model('Chat', chatSchema);
