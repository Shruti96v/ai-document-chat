import multer from 'multer';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const maxBytes = env.MAX_FILE_SIZE_MB * 1024 * 1024;

/**
 * Stores uploaded PDFs in memory rather than disk so the app works seamlessly in
 * ephemeral containers and avoids stale temporary files on disk.
 * Validates MIME type and `.pdf` extension before buffering, and a downstream
 * magic-byte check (`%PDF-`) guarantees non-PDF files cannot be spoofed.
 */
export const pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: maxBytes,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const isPdfMime =
      file.mimetype === 'application/pdf' || file.mimetype === 'application/x-pdf';
    const hasPdfExt = file.originalname.toLowerCase().endsWith('.pdf');

    if (!isPdfMime || !hasPdfExt) {
      return cb(new AppError('Only valid PDF files are allowed', 400, 'INVALID_FILE_TYPE'));
    }
    return cb(null, true);
  },
});

export function validatePdfBuffer(req, _res, next) {
  if (!req.file) {
    return next(new AppError('Please attach a PDF file under the "file" field', 400, 'MISSING_FILE'));
  }

  // Verify PDF magic header (%PDF-) to guard against renamed non-PDF uploads
  const header = req.file.buffer.subarray(0, 5).toString('ascii');
  if (header !== '%PDF-') {
    return next(new AppError('Uploaded file is not a valid PDF document', 400, 'INVALID_PDF_MAGIC'));
  }

  return next();
}
