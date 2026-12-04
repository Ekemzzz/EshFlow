import { sendAuthEmail } from '../src/services/email.service.js';
import { env } from '../src/config/env.js';

const to = process.argv[2] || env.SMTP_USER;

console.log('Active EMAIL_PROVIDER:', env.EMAIL_PROVIDER);
console.log('MAIL_FROM:', env.MAIL_FROM);

try {
  const result = await sendAuthEmail({
    to,
    type: 'email_verification',
    token: 'direct-path-test-token',
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });
  console.log('sendAuthEmail returned:', JSON.stringify(result));
  console.log(result.developmentAction ? 'RESULT: disabled (nothing was sent)' : 'RESULT: sent');
} catch (error) {
  console.error('sendAuthEmail threw:', error.code || '', error.message);
  process.exit(1);
}
