import {
  archiveTask,
  createTask,
  getTaskDetails,
  listTasks,
  moveTask,
  restoreTask,
  updateTask,
} from '../services/task.service.js';

export async function postTask(request, response) {
  const task = await createTask(request.project, request.auth.userId, request.body);
  response.status(201).json({ task });
}

export async function getTasks(request, response) {
  const tasks = await listTasks(request.project.id, request.validatedQuery);
  response.json({ tasks });
}

export async function getTask(request, response) {
  const details = await getTaskDetails(request.task.id);
  response.json(details);
}

export async function patchTask(request, response) {
  const task = await updateTask(request.project, request.task, request.auth.userId, request.body);
  response.json({ task });
}

export async function postMove(request, response) {
  const task = await moveTask(request.project, request.task, request.auth.userId, request.body);
  response.json({ task });
}

export async function postArchive(request, response) {
  const task = await archiveTask(request.project, request.task, request.auth.userId);
  response.json({ task });
}

export async function postRestore(request, response) {
  const task = await restoreTask(request.project, request.task, request.auth.userId);
  response.json({ task });
}
