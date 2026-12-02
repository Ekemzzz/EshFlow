import { prisma } from '../src/config/database.js';
import { hashPassword } from '../src/lib/password.js';
import { slugify } from '../src/lib/slug.js';

// Seeds a demo workspace with enough history that the dashboard, reports and
// activity feed are not empty on a fresh deployment. Re-runnable: every entity
// is looked up or upserted on a unique key, so a second run only tops up.
//
//   $env:DEMO_EMAIL='you@example.com'; $env:DEMO_PASSWORD='...';
//   npm run seed:demo --workspace @eshflow/backend
//
// Attachments are deliberately not seeded: an Attachment row without bytes in
// the storage provider produces a download link that fails.

const email = process.env.DEMO_EMAIL || 'demo@eshflow.local';
const password = process.env.DEMO_PASSWORD || 'EshflowDemo2026!';
const fullName = process.env.DEMO_NAME || 'Demo User';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date();
const daysAgo = (days) => new Date(now.getTime() - days * DAY);
const daysAhead = (days) => new Date(now.getTime() + days * DAY);

// Default columns mirror project.service.js so the board looks application-true.
const defaultColumns = [
  { name: 'To Do', position: 0, isDone: false },
  { name: 'In Progress', position: 1, isDone: false },
  { name: 'Done', position: 2, isDone: true },
];

const projects = [
  {
    name: 'Q1 Launch',
    description: 'Everything between the current build and a public URL.',
    dueDate: daysAhead(21),
    milestones: [
      { title: 'Feature freeze', dueDate: daysAhead(10), createdDaysAgo: 18 },
      { title: 'Deploy rehearsal', dueDate: daysAgo(4), createdDaysAgo: 20, completedDaysAgo: 4 },
    ],
    // column index 0 = To Do, 1 = In Progress, 2 = Done
    tasks: [
      {
        column: 2,
        title: 'Reserve production domain',
        priority: 'medium',
        created: 20,
        completed: 17,
      },
      {
        column: 2,
        title: 'Apply migrations to the production branch',
        priority: 'high',
        created: 18,
        completed: 15,
      },
      {
        column: 2,
        title: 'Replace development JWT secrets',
        priority: 'urgent',
        created: 16,
        completed: 14,
      },
      {
        column: 2,
        title: 'Verify pooled migration path end to end',
        priority: 'medium',
        created: 13,
        completed: 9,
      },
      {
        column: 2,
        title: 'Write the README setup walkthrough',
        priority: 'low',
        created: 11,
        completed: 8,
      },
      {
        column: 1,
        title: 'Configure transactional email delivery',
        priority: 'high',
        created: 9,
        due: 3,
      },
      {
        column: 1,
        title: 'Move attachments onto object storage',
        priority: 'urgent',
        created: 7,
        due: 2,
      },
      {
        column: 0,
        title: 'Provision a persistent process for WebSockets',
        priority: 'high',
        created: 6,
        due: 5,
      },
      {
        column: 0,
        title: 'Set SPA rewrites on the static host',
        priority: 'medium',
        created: 4,
        due: 6,
      },
      { column: 0, title: 'Load-test the readiness endpoint', priority: 'low', created: 2, due: 9 },
      { column: 0, title: 'Draft a rollback checklist', priority: 'medium', created: 1, due: 12 },
    ],
  },
  {
    name: 'Workspace polish',
    description: 'Smaller improvements that keep piling up.',
    dueDate: daysAhead(35),
    milestones: [{ title: 'Mobile layout audit', dueDate: daysAhead(7), createdDaysAgo: 12 }],
    tasks: [
      {
        column: 2,
        title: 'Fix horizontal overflow in the header nav',
        priority: 'high',
        created: 15,
        completed: 12,
      },
      {
        column: 2,
        title: 'Add empty states to the board columns',
        priority: 'low',
        created: 12,
        completed: 10,
      },
      {
        column: 1,
        title: 'Rework the deadline panel density',
        priority: 'medium',
        created: 8,
        due: 4,
      },
      {
        column: 0,
        title: 'Review report date-range defaults',
        priority: 'medium',
        created: 5,
        due: 8,
      },
      { column: 0, title: 'Trim the first-load bundle', priority: 'low', created: 3, due: 14 },
    ],
  },
];

const comments = [
  {
    taskTitle: 'Move attachments onto object storage',
    body: 'Local disk is wiped on every redeploy, so this one blocks launch.',
  },
  {
    taskTitle: 'Configure transactional email delivery',
    body: 'Boots fine once the provider key is set; invitations still need a verified sender.',
  },
  {
    taskTitle: 'Apply migrations to the production branch',
    body: 'Ran through the pooled path. Direct TCP is still blocked on this network.',
  },
];

async function main() {
  const passwordHash = await hashPassword(password);

  const user = await prisma.user.upsert({
    where: { email },
    update: { fullName },
    create: {
      email,
      passwordHash,
      fullName,
      timezone: 'UTC',
      emailVerifiedAt: new Date(),
    },
  });

  // The slug comes from the workspace name, not the demo user's name, so
  // re-running with a different DEMO_NAME finds the same workspace instead of
  // creating a second one.
  const workspaceName = 'Eshflow Demo';
  const slug = slugify(workspaceName);

  const workspace = await prisma.workspace.upsert({
    where: { slug },
    update: {},
    create: { name: workspaceName, slug },
  });

  await prisma.workspaceMember.upsert({
    where: { workspaceId_userId: { workspaceId: workspace.id, userId: user.id } },
    update: { role: 'owner' },
    create: { workspaceId: workspace.id, userId: user.id, role: 'owner' },
  });

  console.log(`Workspace ${workspace.name} · user ${user.email}`);

  for (const spec of projects) {
    let project = await prisma.project.findFirst({
      where: { workspaceId: workspace.id, name: spec.name },
      include: { columns: { orderBy: { position: 'asc' } }, tasks: true },
    });

    if (!project) {
      project = await prisma.project.create({
        data: {
          workspaceId: workspace.id,
          name: spec.name,
          description: spec.description,
          dueDate: spec.dueDate,
          createdById: user.id,
          createdAt: daysAgo(21),
          columns: { create: defaultColumns },
        },
        include: { columns: { orderBy: { position: 'asc' } } },
      });
      console.log(`Created project ${project.name}`);
    }

    for (const milestone of spec.milestones) {
      const existing = await prisma.milestone.findFirst({
        where: { projectId: project.id, title: milestone.title },
      });
      if (existing) continue;
      await prisma.milestone.create({
        data: {
          projectId: project.id,
          title: milestone.title,
          dueDate: milestone.dueDate,
          createdById: user.id,
          createdAt: daysAgo(milestone.createdDaysAgo),
          completedAt: milestone.completedDaysAgo ? daysAgo(milestone.completedDaysAgo) : null,
        },
      });
    }

    // Counted rather than read off the loaded project, because a project this
    // run just created was returned without its tasks relation.
    const taskCount = await prisma.task.count({ where: { projectId: project.id } });
    if (taskCount > 0) {
      console.log(`Project ${project.name} already has tasks; leaving the board as is.`);
      continue;
    }

    // Positions are contiguous per column, matching task.service nextPosition().
    const counters = new Map();
    for (const [index, taskSpec] of spec.tasks.entries()) {
      const column = project.columns[taskSpec.column];
      const position = counters.get(column.id) ?? 0;
      counters.set(column.id, position + 1);
      const createdAt = daysAgo(taskSpec.created);

      await prisma.task.create({
        data: {
          projectId: project.id,
          columnId: column.id,
          title: taskSpec.title,
          priority: taskSpec.priority,
          position,
          assigneeId: user.id,
          createdById: user.id,
          dueDate: taskSpec.due ? daysAhead(taskSpec.due) : null,
          completedAt: column.isDone && taskSpec.completed ? daysAgo(taskSpec.completed) : null,
          createdAt,
        },
      });

      await prisma.activity.create({
        data: {
          workspaceId: workspace.id,
          projectId: project.id,
          userId: user.id,
          action: 'task_created',
          metadata: { title: taskSpec.title },
          createdAt,
        },
      });

      if (column.isDone && taskSpec.completed) {
        await prisma.activity.create({
          data: {
            workspaceId: workspace.id,
            projectId: project.id,
            userId: user.id,
            action: 'task_completed',
            metadata: { title: taskSpec.title },
            createdAt: daysAgo(taskSpec.completed),
          },
        });
      }

      if (index % 3 === 0) {
        await prisma.activity.create({
          data: {
            workspaceId: workspace.id,
            projectId: project.id,
            userId: user.id,
            action: 'task_moved',
            metadata: { title: taskSpec.title, to: column.name },
            createdAt: daysAgo(Math.max(taskSpec.created - 1, 0)),
          },
        });
      }
    }

    console.log(
      `Project ${project.name}: ${spec.tasks.length} tasks across ${project.columns.length} columns`,
    );
  }

  for (const comment of comments) {
    const task = await prisma.task.findFirst({ where: { title: comment.taskTitle } });
    if (!task) continue;
    const existing = await prisma.comment.findFirst({
      where: { taskId: task.id, authorId: user.id, body: comment.body },
    });
    if (existing) continue;
    await prisma.comment.create({
      data: { taskId: task.id, authorId: user.id, body: comment.body, createdAt: daysAgo(2) },
    });
  }

  const totals = await Promise.all([
    prisma.project.count({ where: { workspaceId: workspace.id } }),
    prisma.task.count({ where: { project: { workspaceId: workspace.id } } }),
    prisma.milestone.count({ where: { project: { workspaceId: workspace.id } } }),
    prisma.activity.count({ where: { workspaceId: workspace.id } }),
    prisma.comment.count({ where: { authorId: user.id } }),
  ]);

  console.log(
    `Done — ${totals[0]} projects, ${totals[1]} tasks, ${totals[2]} milestones, ${totals[3]} activities, ${totals[4]} comments.`,
  );
  console.log(`Sign in with ${email} / ${password}`);
}

try {
  await main();
} catch (error) {
  console.error('Seed failed:', error.message || error);
  process.exitCode = 1;
} finally {
  // An idle pooled Neon WebSocket can outlive a short script and crash it.
  await prisma.$disconnect();
}
