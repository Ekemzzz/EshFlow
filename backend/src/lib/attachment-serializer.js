export function toPublicAttachment(attachment) {
  return {
    id: attachment.id,
    taskId: attachment.taskId,
    fileName: attachment.fileName,
    mimeType: attachment.mimeType,
    sizeBytes: attachment.sizeBytes,
    uploadedById: attachment.uploadedById,
    uploadedByName: attachment.uploadedBy?.fullName ?? null,
    createdAt: attachment.createdAt,
  };
}
