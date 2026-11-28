import {
  acceptInvitation,
  cancelInvitation,
  createInvitation,
  listInvitations,
  previewInvitation,
  resendInvitation,
} from '../services/invitation.service.js';

export async function postInvitation(request, response) {
  const result = await createInvitation(request.workspace, request.membership, request.body);
  response.status(201).json(result);
}

export async function getInvitations(request, response) {
  const invitations = await listInvitations(request.workspace.id);
  response.json({ invitations });
}

export async function postInvitationResend(request, response) {
  const result = await resendInvitation(
    request.workspace,
    request.membership,
    request.params.invitationId,
  );
  response.json(result);
}

export async function deleteInvitation(request, response) {
  await cancelInvitation(request.workspace, request.membership, request.params.invitationId);
  response.status(204).send();
}

export async function postInvitationPreview(request, response) {
  const result = await previewInvitation(request.body.token);
  response.json(result);
}

export async function postInvitationAccept(request, response) {
  const workspace = await acceptInvitation(request.body.token, request.user);
  response.json({ workspace });
}
