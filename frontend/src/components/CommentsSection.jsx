import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as commentService from '../features/tasks/comment-service';
import { formatDate } from '../lib/format-date';
import { Alert } from './Alert';
import { Button } from './Button';
import { inputClass } from './FormField';

export function CommentsSection({ workspaceId, projectId, taskId, members, role, currentUserId }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const commentsKey = ['comments', taskId];
  const commentsQuery = useQuery({
    queryKey: commentsKey,
    queryFn: () => commentService.listComments(workspaceId, projectId, taskId),
  });
  const comments = commentsQuery.data?.comments ?? [];

  const canComment = role !== 'viewer';
  const canModerate = role === 'owner' || role === 'admin';
  const mentionOptions = members.filter((member) => member.userId !== currentUserId);

  function refresh() {
    queryClient.invalidateQueries({ queryKey: commentsKey });
  }

  async function run(action) {
    setBusy(true);
    setError('');
    try {
      await action();
      refresh();
      return true;
    } catch (actionError) {
      setError(actionError.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!draft.trim()) return;
    const ok = await run(() => commentService.addComment(workspaceId, projectId, taskId, draft));
    if (ok) setDraft('');
  }

  async function handleSaveEdit(commentId) {
    if (!editDraft.trim()) return;
    const ok = await run(() =>
      commentService.editComment(workspaceId, projectId, taskId, commentId, editDraft),
    );
    if (ok) setEditingId(null);
  }

  async function handleDelete(commentId) {
    if (!window.confirm('Delete this comment?')) return;
    await run(() => commentService.deleteComment(workspaceId, projectId, taskId, commentId));
  }

  function insertMention(email) {
    if (!email) return;
    setDraft((current) => `${current}${current && !current.endsWith(' ') ? ' ' : ''}@${email} `);
  }

  return (
    <div>
      <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-400">Comments</h3>
      {error && (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      )}
      {commentsQuery.isPending ? (
        <p className="mt-3 text-sm text-slate-500" role="status">
          Loading comments…
        </p>
      ) : (
        <ul className="mt-3 space-y-4">
          {comments.length === 0 && <p className="text-sm text-slate-500">No comments yet.</p>}
          {comments.map((comment) => (
            <li key={comment.id} className="rounded-xl border border-slate-800 bg-slate-950/50 p-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-semibold text-slate-200">{comment.authorName}</span>
                <span>{formatDate(comment.createdAt, { withTime: true })}</span>
                {comment.editedAt && <span>· edited</span>}
                <span className="ml-auto flex gap-2">
                  {comment.authorId === currentUserId && editingId !== comment.id && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setEditingId(comment.id);
                        setEditDraft(comment.body);
                      }}
                      className="font-semibold text-indigo-400 hover:underline"
                    >
                      Edit
                    </button>
                  )}
                  {(comment.authorId === currentUserId || canModerate) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDelete(comment.id)}
                      className="font-semibold text-rose-400 hover:underline"
                    >
                      Delete
                    </button>
                  )}
                </span>
              </div>
              {editingId === comment.id ? (
                <div className="mt-2 space-y-2">
                  <textarea
                    value={editDraft}
                    onChange={(event) => setEditDraft(event.target.value)}
                    rows={3}
                    aria-label="Edit comment"
                    className={inputClass}
                  />
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      loading={busy}
                      onClick={() => handleSaveEdit(comment.id)}
                      className="px-3 py-1.5 text-xs"
                    >
                      Save
                    </Button>
                    <Button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="bg-slate-700 px-3 py-1.5 text-xs hover:bg-slate-600"
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-300">
                  {comment.body}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {canComment && (
        <form onSubmit={handleSubmit} className="mt-4 space-y-2">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={3}
            placeholder="Write a comment… use @email to mention a teammate"
            aria-label="New comment"
            className={inputClass}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" loading={busy} className="px-3 py-1.5 text-xs">
              Comment
            </Button>
            {mentionOptions.length > 0 && (
              <select
                value=""
                onChange={(event) => insertMention(event.target.value)}
                aria-label="Mention a teammate"
                className={`${inputClass} mt-0 w-auto py-1.5 text-xs`}
              >
                <option value="">Mention a teammate…</option>
                {mentionOptions.map((member) => (
                  <option key={member.userId} value={member.email}>
                    {member.fullName}
                  </option>
                ))}
              </select>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
