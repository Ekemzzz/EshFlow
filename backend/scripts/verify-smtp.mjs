import 'dotenv/config';
import nodemailer from 'nodemailer';

const host = process.env.SMTP_HOST;
const port = Number(process.env.SMTP_PORT);
const user = process.env.SMTP_USER;
const pass = process.env.SMTP_PASS;
const from = process.env.MAIL_FROM;

console.log('SMTP config under test:', {
  host,
  port,
  user,
  pass: pass ? `${pass.slice(0, 2)}****${pass.slice(-2)}` : '(empty)',
  from,
});

const transport = nodemailer.createTransport({
  host,
  port,
  secure: port === 465,
  auth: user ? { user, pass } : undefined,
});

try {
  await transport.verify();
  console.log('AUTH OK: Gmail accepted the credentials.');
} catch (error) {
  console.error('AUTH FAILED:', error.code || '', error.message);
  process.exit(1);
}

const to = process.argv[2] || user;
try {
  const info = await transport.sendMail({
    from,
    to,
    subject: 'Eshflow SMTP test',
    text: 'If you can read this, Gmail SMTP delivery works.',
  });
  console.log('SEND OK: Gmail accepted the message. id =', info.messageId);
  console.log('Sent to:', to);
} catch (error) {
  console.error('SEND FAILED:', error.code || '', error.message);
  process.exit(1);
}
