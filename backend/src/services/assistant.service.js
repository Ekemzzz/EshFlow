import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../errors/app-error.js';
import { todayInTimezone } from '../lib/dates.js';
import { assistantEnabled, runModelTurn } from '../lib/ai-provider.js';
import { PROPOSAL_TOOLS, createToolRunner, toolDefinitions } from '../lib/assistant-tools.js';
import { emitToUser } from './realtime.service.js';

// The assistant answers questions about one workspace and proposes changes; it
// never applies them. Everything the model can see comes from the read tools in
// lib/assistant-tools.js, executed server-side with the workspace id already
// closed over, so a workspace id inside a model-supplied argument is simply
// ignored. Writes only ever happen when the user presses Apply on a card, which
// calls an ordinary task endpoint as an ordinary session.

const PROGRESS_EVENT = 'assistant:chunk';
const DONE_EVENT = 'assistant:done';
const FALLBACK_ANSWER =
  'I could not find anything that answers that. Try naming a project or a person.';

// Proposal counts live in memory, keyed by UTC day, and are deliberately not a
// table: they are a cost brake, not a record. On a single instance the cap is
// exact; with more than one it is per instance, which is close enough for the
// purpose. Nothing here outlives a restart.
const actionCounts = new Map();

function actionKey(userId, today) {
  return `${today}|${userId}`;
}

function actionsToday(userId, today) {
  return actionCounts.get(actionKey(userId, today)) ?? 0;
}

function recordAction(userId, today) {
  if (actionCounts.size > 2000) {
    for (const key of actionCounts.keys()) {
      if (!key.startsWith(`${today}|`)) actionCounts.delete(key);
    }
  }
  actionCounts.set(actionKey(userId, today), actionsToday(userId, today) + 1);
}

function systemPrompt({ workspaceName, fullName, role, today }) {
  return [
    'You are the assistant inside Eshflow, a team task manager. You are reading one workspace for a single signed-in user.',
    '',
    `Workspace: ${workspaceName}`,
    `You are answering for: ${fullName} (${role})`,
    `Today is ${today} (UTC calendar date). Never assume a different date.`,
    '',
    'Rules:',
    '- Answer only from tools you call. Never invent a task, a person, a project or a date, and never quote an id.',
    '- Call a tool before saying anything about what exists. If a tool returns nothing, say so.',
    '- Be brief and plain. Short sentences, no headings, no emoji. Dates as calendar dates, not "in 3 days".',
    '- When the user asks for something to be created, changed or moved, call the matching propose tool instead of describing it. The user confirms on a card.',
    '- Propose at most one action per turn. If several changes are wanted, propose the first and say the rest can follow.',
    '- Only fill fields the user actually gave you. Leave the rest blank rather than guessing; the card lets them choose.',
    '- If a tool reports a name is ambiguous, ask the user which one they mean instead of picking.',
    '- You cannot write anything. Nothing happens until the user presses Apply.',
    '- If the request is outside this workspace, say you can only talk about this workspace.',
  ].join('\n');
}

function progress(userId, workspaceId, text) {
  emitToUser(userId, PROGRESS_EVENT, { type: 'status', workspaceId, text });
}

function describeCall(name, args) {
  const target = args?.projectName ?? args?.assigneeName ?? args?.taskTitle ?? args?.query;
  if (name === 'propose_create_task')
    return `Proposing a task${args?.title ? `: ${args.title}` : ''}`;
  if (name === 'propose_move_task') return `Proposing a move for "${args?.taskTitle ?? ''}"`;
  if (name === 'list_projects') return 'Reading projects';
  if (name === 'list_members') return 'Reading the team';
  if (name === 'project_summary') return `Summarising ${target ?? 'the project'}`;
  if (name === 'search_tasks') return target ? `Looking up ${target}` : 'Looking through tasks';
  return 'Checking the workspace';
}

export function assistantStatus() {
  return {
    enabled: assistantEnabled(),
    provider: assistantEnabled() ? env.AI_PROVIDER : null,
    // The panel shows its suggestion chips from this, so a disabled server
    // never offers a question that would only error.
    model: assistantEnabled() ? env.AI_MODEL : null,
  };
}

export async function askAssistant({ workspace, membership, userId, message, history }) {
  if (!assistantEnabled()) {
    throw new AppError(503, 'AI_DISABLED', 'The assistant is not configured on this server yet.');
  }

  const viewer = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, fullName: true, timezone: true },
  });
  const today = todayInTimezone(viewer?.timezone ?? 'UTC');
  const runner = createToolRunner({
    workspaceId: workspace.id,
    userId,
    today,
    workspaceName: workspace.name,
  });

  const messages = [
    {
      role: 'system',
      text: systemPrompt({
        workspaceName: workspace.name,
        fullName: viewer?.fullName ?? 'you',
        role: membership.role,
        today,
      }),
    },
    // Older turns carry no tool results, which is fine: they exist so "and the
    // ones assigned to Etim?" resolves against what was just said.
    ...history.map((turn) => ({ role: turn.role, text: turn.text })),
    { role: 'user', text: message },
  ];

  const actions = [];
  const usage = { promptTokens: 0, completionTokens: 0 };
  let answer = '';

  for (let round = 0; round <= runner.maxRounds; round += 1) {
    // The last round runs without tools, which is what forces an answer rather
    // than another lookup.
    const exhausted = round === runner.maxRounds;
    const reply = await runModelTurn({
      messages,
      tools: exhausted ? [] : toolDefinitions,
    });

    usage.promptTokens += reply.usage.promptTokens;
    usage.completionTokens += reply.usage.completionTokens;

    if (reply.text) answer = reply.text;

    if (!reply.toolCalls.length) break;
    if (exhausted) break;

    messages.push({ role: 'assistant', text: reply.text ?? '', toolCalls: reply.toolCalls });

    for (const call of reply.toolCalls) {
      const isProposal = PROPOSAL_TOOLS.has(call.name);
      let result;

      if (isProposal && actions.length >= 1) {
        result = {
          status: 'rejected',
          message: 'One action per turn is allowed. Wait for the user to confirm this card.',
        };
      } else if (isProposal && actionsToday(userId, today) >= env.AI_MAX_ACTIONS_PER_DAY) {
        // Answers stay available; only new cards are capped.
        result = {
          status: 'rejected',
          message: `This user has reached the limit of ${env.AI_MAX_ACTIONS_PER_DAY} proposed changes today. Answer questions, but do not propose more work.`,
        };
      } else {
        progress(userId, workspace.id, describeCall(call.name, call.args));
        try {
          result = await runner.execute(call.name, call.args);
        } catch (error) {
          logger.error({ err: error, tool: call.name }, 'Assistant tool failed');
          result = {
            output: { status: 'tool_error', message: 'That lookup failed. Say so plainly.' },
          };
        }
      }

      if (result.action) {
        actions.push(result.action);
        recordAction(userId, today);
        // The resolution trace, so a misread name is reconstructable later.
        // Nothing was written: this is a proposal the user has not seen yet.
        logger.info(
          {
            workspaceId: workspace.id,
            userId,
            proposalId: result.action.id,
            kind: result.action.kind,
            unresolved: result.action.unresolved,
            fields: Object.fromEntries(
              Object.entries(result.action.fields).map(([key, value]) => [
                key,
                typeof value === 'string' && value.length > 80 ? `${value.slice(0, 80)}…` : value,
              ]),
            ),
          },
          'Assistant proposed an action',
        );
      }

      messages.push({
        role: 'tool',
        callId: call.id,
        name: call.name,
        result: result.output ?? result,
      });
    }
  }

  if (!answer.trim()) {
    answer = actions.length ? 'Here is a change for you to review.' : FALLBACK_ANSWER;
  }

  const payload = { answer, actions, today, usage };

  logger.info(
    {
      workspaceId: workspace.id,
      userId,
      provider: env.AI_PROVIDER,
      model: env.AI_MODEL,
      actions: actions.length,
      ...usage,
    },
    'Assistant turn completed',
  );

  emitToUser(userId, DONE_EVENT, { workspaceId: workspace.id, ...payload });
  return payload;
}
