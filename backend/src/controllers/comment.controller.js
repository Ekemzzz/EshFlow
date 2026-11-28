import {
  addComment,
  deleteComment,
  editComment,
  listComments,
} from '../services/comment.service.js';

export async function getComments(request, response) {
  const comments = await listComments(request.task.id);
  response.json({ comments });
}

export async function postComment(request, response) {
  const comment = await addComment(request.project, request.task, request.user, request.body.body);
  response.status(201).json({ comment });
}

export async function patchComment(request, response) {
  const comment = await editComment(
    request.project,
    request.task,
    request.comment,
    request.user,
    request.body.body,
  );
  response.json({ comment });
}

export async function deleteCommentController(request, response) {
  await deleteComment(
    request.project,
    request.task,
    request.comment,
    request.user,
    request.membership.role,
  );
  response.status(204).send();
}
