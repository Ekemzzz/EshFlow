import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/use-auth';
import { useWorkspaces } from '../workspaces/use-workspaces';
import {
  connectRealtime,
  disconnectRealtime,
  joinWorkspaceRoom,
  leaveWorkspaceRoom,
} from './realtime-service';

const taskEvents = ['task:created', 'task:updated', 'task:moved', 'task:archived', 'task:restored'];
const commentEvents = ['comment:added', 'comment:updated', 'comment:deleted'];
const attachmentEvents = ['attachment:added', 'attachment:deleted'];
const milestoneEvents = ['milestone:added', 'milestone:updated', 'milestone:deleted'];

// Bridges socket events into the TanStack Query cache. Events only trigger
// refetches/patches of server data — PostgreSQL remains the source of truth.
export function RealtimeProvider({ children }) {
  const { status } = useAuth();
  const { selectedWorkspace } = useWorkspaces();
  const queryClient = useQueryClient();
  const workspaceId = selectedWorkspace?.id ?? null;

  useEffect(() => {
    if (status !== 'authenticated') {
      disconnectRealtime();
      return undefined;
    }
    const socket = connectRealtime();
    if (workspaceId) joinWorkspaceRoom(workspaceId);

    const invalidateProject = (projectId) => {
      queryClient.invalidateQueries({ queryKey: ['project', workspaceId, projectId] });
      queryClient.invalidateQueries({ queryKey: ['workspace-activity', workspaceId] });
    };
    const invalidatePlanning = () => {
      queryClient.invalidateQueries({ queryKey: ['dashboard', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['calendar', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['reports', workspaceId] });
    };
    const onTaskEvent = ({ task, projectId }) => {
      queryClient.invalidateQueries({ queryKey: ['tasks', workspaceId, projectId] });
      queryClient.invalidateQueries({ queryKey: ['task', workspaceId, projectId, task.id] });
      invalidateProject(projectId);
      invalidatePlanning();
    };
    const onCommentEvent = ({ taskId, projectId }) => {
      queryClient.invalidateQueries({ queryKey: ['comments', taskId] });
      queryClient.invalidateQueries({ queryKey: ['task', workspaceId, projectId, taskId] });
      invalidateProject(projectId);
    };
    const onAttachmentEvent = ({ taskId, projectId }) => {
      queryClient.invalidateQueries({ queryKey: ['attachments', taskId] });
      queryClient.invalidateQueries({ queryKey: ['task', workspaceId, projectId, taskId] });
      invalidateProject(projectId);
    };
    const onMilestoneEvent = ({ projectId }) => {
      queryClient.invalidateQueries({ queryKey: ['milestones', projectId] });
      invalidateProject(projectId);
      invalidatePlanning();
    };
    const onNotification = ({ notification }) => {
      queryClient.setQueryData(['notifications'], (old) => ({
        notifications: [notification, ...(old?.notifications ?? [])].slice(0, 50),
        unreadCount: (old?.unreadCount ?? 0) + 1,
      }));
    };

    taskEvents.forEach((event) => socket.on(event, onTaskEvent));
    commentEvents.forEach((event) => socket.on(event, onCommentEvent));
    attachmentEvents.forEach((event) => socket.on(event, onAttachmentEvent));
    milestoneEvents.forEach((event) => socket.on(event, onMilestoneEvent));
    socket.on('notification:new', onNotification);

    return () => {
      if (workspaceId) leaveWorkspaceRoom(workspaceId);
      taskEvents.forEach((event) => socket.off(event, onTaskEvent));
      commentEvents.forEach((event) => socket.off(event, onCommentEvent));
      attachmentEvents.forEach((event) => socket.off(event, onAttachmentEvent));
      milestoneEvents.forEach((event) => socket.off(event, onMilestoneEvent));
      socket.off('notification:new', onNotification);
    };
  }, [status, workspaceId, queryClient]);

  return children;
}
