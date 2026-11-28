export function computeProjectProgress(totalTasks, doneTasks) {
  const progressPercent = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
  return { totalTasks, doneTasks, progressPercent };
}
