import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as attachmentService from '../features/tasks/attachment-service';
import { formatBytes } from '../lib/format-bytes';
import { formatDate } from '../lib/format-date';
import { Alert } from './Alert';
import { Button } from './Button';

const acceptTypes =
  '.png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.csv,.json,.zip,.doc,.docx,.xls,.xlsx,.ppt,.pptx';

function isPreviewable(mimeType) {
  return mimeType.startsWith('image/') || mimeType === 'application/pdf';
}

export function AttachmentsSection({ workspaceId, projectId, taskId, role, currentUserId }) {
  const queryClient = useQueryClient();
  const fileInputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const attachmentsKey = ['attachments', taskId];
  const attachmentsQuery = useQuery({
    queryKey: attachmentsKey,
    queryFn: () => attachmentService.listAttachments(workspaceId, projectId, taskId),
  });
  const attachments = attachmentsQuery.data?.attachments ?? [];

  const canUpload = role !== 'viewer';
  const canModerate = role === 'owner' || role === 'admin';

  function refresh() {
    queryClient.invalidateQueries({ queryKey: attachmentsKey });
  }

  async function run(action) {
    setBusy(true);
    setError('');
    try {
      await action();
      refresh();
    } catch (actionError) {
      setError(actionError.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    await run(() => attachmentService.uploadAttachment(workspaceId, projectId, taskId, file));
  }

  async function openFile(attachment, disposition) {
    await run(async () => {
      const blob = await attachmentService.fetchAttachmentBlob(
        workspaceId,
        projectId,
        taskId,
        attachment.id,
        disposition,
      );
      const url = URL.createObjectURL(blob);
      if (disposition === 'inline') {
        window.open(url, '_blank', 'noopener');
      } else {
        const link = document.createElement('a');
        link.href = url;
        link.download = attachment.fileName;
        link.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    });
  }

  async function handleDelete(attachment) {
    if (!window.confirm(`Delete "${attachment.fileName}"?`)) return;
    await run(() =>
      attachmentService.deleteAttachment(workspaceId, projectId, taskId, attachment.id),
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-400">
          Attachments
        </h3>
        {canUpload && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept={acceptTypes}
              onChange={handleUpload}
              className="hidden"
              aria-label="Choose file to attach"
            />
            <Button
              type="button"
              loading={busy}
              onClick={() => fileInputRef.current?.click()}
              className="bg-slate-700 px-3 py-1.5 text-xs hover:bg-slate-600"
            >
              Upload file
            </Button>
          </>
        )}
      </div>
      {error && (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      )}
      {attachmentsQuery.isPending ? (
        <p className="mt-3 text-sm text-slate-500" role="status">
          Loading attachments…
        </p>
      ) : attachments.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">No files attached.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {attachments.map((attachment) => (
            <li
              key={attachment.id}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/50 p-3 text-sm"
            >
              <div className="mr-auto min-w-0">
                <p className="truncate font-semibold text-slate-200">{attachment.fileName}</p>
                <p className="text-xs text-slate-500">
                  {formatBytes(attachment.sizeBytes)} · {attachment.uploadedByName} ·{' '}
                  {formatDate(attachment.createdAt)}
                </p>
              </div>
              {isPreviewable(attachment.mimeType) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => openFile(attachment, 'inline')}
                  className="text-xs font-semibold text-indigo-400 hover:underline"
                >
                  Preview
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => openFile(attachment, 'attachment')}
                className="text-xs font-semibold text-indigo-400 hover:underline"
              >
                Download
              </button>
              {(attachment.uploadedById === currentUserId || canModerate) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDelete(attachment)}
                  className="text-xs font-semibold text-rose-400 hover:underline"
                >
                  Delete
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
