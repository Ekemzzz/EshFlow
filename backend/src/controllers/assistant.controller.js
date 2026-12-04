import { askAssistant, assistantStatus } from '../services/assistant.service.js';

// Thin by design: the workspace and the caller are already resolved and
// authorised by requireWorkspaceMembership, and the assistant service accepts
// nothing else that could redirect them.
export async function postAssistantMessage(request, response) {
  const payload = await askAssistant({
    workspace: request.workspace,
    membership: request.membership,
    userId: request.auth.userId,
    message: request.body.message,
    history: request.body.history,
  });
  response.json(payload);
}

export async function getAssistantStatus(request, response) {
  response.json(assistantStatus());
}
