import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toPublicComment } from '../src/lib/comment-serializer.js';
import { parseMentionEmails } from '../src/lib/mentions.js';
import { toPublicNotification } from '../src/lib/notification-serializer.js';
import { maxUploadBytes, validateUpload } from '../src/lib/storage.js';
import {
  attachmentFileQuerySchema,
  commentBodySchema,
} from '../src/validation/comment.validation.js';
import { notificationPreferencesSchema } from '../src/validation/notification.validation.js';

test('mention parsing extracts, lowercases, and dedupes emails', () => {
  const body = `ping @Alice@Example.com and @bob@example.com twice @bob@example.com`;
  assert.deepEqual(parseMentionEmails(body), ['alice@example.com', 'bob@example.com']);
  assert.deepEqual(parseMentionEmails('no mentions here'), []);
});

test('upload validation accepts allowed types and sanitizes file names', () => {
  const result = validateUpload({ originalname: 'photo.PNG', mimetype: 'image/png', size: 1024 });
  assert.equal(result.fileName, 'photo.PNG');
  assert.equal(result.extension, '.png');

  const traversal = validateUpload({
    originalname: '../../etc/passwd.png',
    mimetype: 'image/png',
    size: 10,
  });
  assert.equal(traversal.fileName, 'passwd.png');
});

test('upload validation rejects missing, oversized, and disallowed files', () => {
  assert.throws(
    () => validateUpload(undefined),
    (error) => error.statusCode === 400 && error.code === 'FILE_REQUIRED',
  );
  assert.throws(
    () =>
      validateUpload({ originalname: 'big.png', mimetype: 'image/png', size: maxUploadBytes + 1 }),
    (error) => error.statusCode === 400 && error.code === 'FILE_TOO_LARGE',
  );
  assert.throws(
    () =>
      validateUpload({ originalname: 'tool.exe', mimetype: 'application/x-msdownload', size: 10 }),
    (error) => error.statusCode === 400 && error.code === 'FILE_TYPE_NOT_ALLOWED',
  );
  // Mime type and extension must agree, not just individually be allowed.
  assert.throws(
    () => validateUpload({ originalname: 'notes.txt', mimetype: 'image/png', size: 10 }),
    (error) => error.statusCode === 400 && error.code === 'FILE_TYPE_NOT_ALLOWED',
  );
});

test('comment body validation trims and bounds length', () => {
  assert.equal(commentBodySchema.parse({ body: '  hello  ' }).body, 'hello');
  assert.throws(() => commentBodySchema.parse({ body: '   ' }));
  assert.throws(() => commentBodySchema.parse({ body: 'x'.repeat(2001) }));
});

test('attachment disposition defaults to download and rejects unknown values', () => {
  assert.equal(attachmentFileQuerySchema.parse({}).disposition, 'attachment');
  assert.equal(attachmentFileQuerySchema.parse({ disposition: 'inline' }).disposition, 'inline');
  assert.throws(() => attachmentFileQuerySchema.parse({ disposition: 'execute' }));
});

test('notification preferences accept partial boolean updates only', () => {
  assert.deepEqual(notificationPreferencesSchema.parse({ notifyOnComments: false }), {
    notifyOnComments: false,
  });
  assert.throws(() => notificationPreferencesSchema.parse({ notifyOnComments: 'no' }));
  assert.throws(() => notificationPreferencesSchema.parse({ emailNotifications: 1 }));
});

test('collaboration serializers expose names without leaking storage details', () => {
  const comment = toPublicComment({
    id: 'c1',
    taskId: 't1',
    authorId: 'u1',
    body: 'hi',
    editedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  assert.equal(comment.authorName, null);

  const notification = toPublicNotification({
    id: 'n1',
    type: 'mention',
    workspaceId: 'w1',
    projectId: 'p1',
    taskId: 't1',
    commentId: 'c1',
    actorId: 'u2',
    actor: { fullName: 'Bob' },
    metadata: {},
    readAt: null,
    createdAt: new Date(),
  });
  assert.equal(notification.actorName, 'Bob');
  assert.equal(notification.readAt, null);
});
