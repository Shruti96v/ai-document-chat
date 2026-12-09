import * as documentService from '../services/documentService.js';

export async function uploadDocument(req, res) {
  const document = await documentService.ingestPdfDocument({
    userId: req.user.userId,
    file: req.file,
  });

  res.status(201).json({ document });
}

export async function listDocuments(req, res) {
  const documents = await documentService.listUserDocuments(req.user.userId);
  res.json({ documents });
}

export async function getDocument(req, res) {
  const document = await documentService.getUserDocumentById(req.user.userId, req.params.id);
  res.json({ document });
}

export async function deleteDocument(req, res) {
  const result = await documentService.deleteUserDocument(req.user.userId, req.params.id);
  res.json(result);
}
