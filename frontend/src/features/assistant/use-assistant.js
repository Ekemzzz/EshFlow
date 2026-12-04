import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { connectRealtime } from '../realtime/realtime-service';
import * as projectService from '../projects/project-service';
import { createTask, moveTask } from '../tasks/task-service';
import { postAssistantMessage } from './assistant-service';

// The transcript lives in memory only: no table, no migration, and a refresh
// clears it. The HTTP response carries the whole answer, so the panel is fully
// functional even when the socket is down — the socket only adds the progress
// line while the assistant is still looking things up.

const HISTORY_TURNS = 12;
const TURN_CHARS = 2000;
const MESSAGE_CHARS = 500;

let sequence = 0;
const nextId = () => `a${(sequence += 1)}`;

export function useAssistant(workspaceId) {
  const queryClient = useQueryClient();
  const [messages, setMessages] = useState([]);
  const [pending, setPending] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [busyAction, setBusyAction] = useState(null);

  useEffect(() => {
    const socket = connectRealtime();
    const onChunk = (payload) => {
      if (payload?.workspaceId && payload.workspaceId !== workspaceId) return;
      if (payload?.text) setProgress(payload.text);
    };
    socket.on('assistant:chunk', onChunk);
    return () => socket.off('assistant:chunk', onChunk);
  }, [workspaceId]);

  const send = useCallback(
    async (text) => {
      const message = String(text ?? '')
        .trim()
        .slice(0, MESSAGE_CHARS);
      if (!message || !workspaceId || pending) return;

      const history = messages.slice(-HISTORY_TURNS).map((turn) => ({
        role: turn.role,
        text: turn.text.slice(0, TURN_CHARS),
      }));

      setMessages((previous) => [...previous, { id: nextId(), role: 'user', text: message }]);
      setPending(true);
      setError('');
      setProgress('Thinking');

      try {
        const result = await postAssistantMessage(workspaceId, { message, history });
        setMessages((previous) => [
          ...previous,
          {
            id: nextId(),
            role: 'assistant',
            text: result.answer,
            actions: (result.actions ?? []).map((action) => ({ ...action, status: 'open' })),
          },
        ]);
      } catch (requestError) {
        setError(requestError.message);
        // Keep the question on screen: the answer is worth retrying by asking
        // again, and pretending it was never asked loses the thread.
        setMessages((previous) => [
          ...previous,
          {
            id: nextId(),
            role: 'assistant',
            text: 'I could not answer that. Ask again in a moment.',
            actions: [],
          },
        ]);
      } finally {
        setPending(false);
        setProgress('');
      }
    },
    [messages, pending, workspaceId],
  );

  const markAction = useCallback((actionId, patch) => {
    setMessages((previous) =>
      previous.map((message) =>
        message.actions?.some((action) => action.id === actionId)
          ? {
              ...message,
              actions: message.actions.map((action) =>
                action.id === actionId ? { ...action, ...patch } : action,
              ),
            }
          : message,
      ),
    );
  }, []);

  // Apply goes through the ordinary task endpoints, so the activity feed,
  // assignment notification, socket broadcast and board update all happen the
  // same way they would if the user had used the New task form.
  const applyAction = useCallback(
    async (action, fields) => {
      if (!workspaceId) return;
      setBusyAction(action.id);
      setError('');
      try {
        if (action.kind === 'create_task') {
          const { task } = await createTask(workspaceId, fields.projectId, {
            columnId: fields.columnId,
            title: fields.title,
            ...(fields.description ? { description: fields.description } : {}),
            ...(fields.priority ? { priority: fields.priority } : {}),
            assigneeId: fields.assigneeId || null,
            dueDate: fields.dueDate || null,
          });
          markAction(action.id, { status: 'applied', taskId: task.id, projectId: task.projectId });
        } else {
          const { task } = await moveTask(workspaceId, fields.projectId, fields.taskId, {
            columnId: fields.columnId,
          });
          markAction(action.id, { status: 'applied', taskId: task.id, projectId: task.projectId });
        }
        queryClient.invalidateQueries({ queryKey: ['project', workspaceId, fields.projectId] });
        queryClient.invalidateQueries({
          queryKey: ['tasks', workspaceId, fields.projectId],
        });
        queryClient.invalidateQueries({ queryKey: ['dashboard', workspaceId] });
      } catch (requestError) {
        setError(requestError.message);
        markAction(action.id, { status: 'failed' });
      } finally {
        setBusyAction(null);
      }
    },
    [markAction, queryClient, workspaceId],
  );

  const discardAction = useCallback(
    (actionId) => markAction(actionId, { status: 'discarded' }),
    [markAction],
  );

  // Only needed when the user switches project on a card: the columns of the
  // new project were never resolved, because the assistant only loaded the ones
  // it guessed.
  const loadColumns = useCallback(
    async (projectId) => {
      const details = await projectService.getProject(workspaceId, projectId);
      return (details.columns ?? []).map((column) => ({ id: column.id, name: column.name }));
    },
    [workspaceId],
  );

  return {
    messages,
    pending,
    progress,
    error,
    busyAction,
    send,
    applyAction,
    discardAction,
    loadColumns,
  };
}
