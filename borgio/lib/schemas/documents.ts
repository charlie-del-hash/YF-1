export const ALLOWED_DOCUMENT_MIME = ["application/pdf", "image/jpeg", "image/png", "image/heic", "image/webp"] as const;
export type AllowedDocumentMime = (typeof ALLOWED_DOCUMENT_MIME)[number];
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
