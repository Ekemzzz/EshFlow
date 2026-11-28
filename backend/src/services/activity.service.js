export async function recordActivity(
  client,
  { workspaceId, projectId = null, taskId = null, userId, action, metadata = null },
) {
  await client.activity.create({
    data: { workspaceId, projectId, taskId, userId, action, metadata },
  });
}
