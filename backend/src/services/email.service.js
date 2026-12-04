import { Resend } from 'resend';
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { AppError } from '../errors/app-error.js';
import { logger } from '../config/logger.js';

let smtpTransport;
function getSmtpTransport() {
  if (!smtpTransport) {
    smtpTransport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    });
  }
  return smtpTransport;
}

const messages = {
  email_verification: {
    subject: 'Verify your Eshflow email',
    path: '/verify-email',
    text: 'Verify your email address to activate your Eshflow account.',
  },
  password_reset: {
    subject: 'Reset your Eshflow password',
    path: '/reset-password',
    text: 'Use this link to choose a new Eshflow password.',
  },
  workspace_invitation: {
    subject: 'You are invited to join a workspace on Eshflow',
    path: '/accept-invitation',
    text: 'Accept this invitation to join the workspace on Eshflow.',
  },
};

export async function sendAuthEmail({ to, type, token, expiresAt, workspaceName, invitedByName }) {
  const message = messages[type];
  const actionUrl = `${env.FRONTEND_URL}${message.path}?token=${encodeURIComponent(token)}`;
  const subject = workspaceName ? `Join ${workspaceName} on Eshflow` : message.subject;
  const text = workspaceName
    ? `${invitedByName ?? 'A teammate'} invited you to join ${workspaceName} on Eshflow.`
    : message.text;

  if (env.EMAIL_PROVIDER === 'disabled') {
    logger.info(
      { emailProvider: 'disabled', emailType: type },
      'Development email delivery disabled',
    );
    return {
      developmentAction: {
        type,
        url: actionUrl,
        expiresAt: expiresAt.toISOString(),
      },
    };
  }

  if (env.EMAIL_PROVIDER === 'smtp') {
    try {
      await getSmtpTransport().sendMail({
        from: env.MAIL_FROM || env.EMAIL_FROM,
        to,
        subject,
        text: `${text}\n\n${actionUrl}`,
        html: `<p>${text}</p><p><a href="${actionUrl}">Continue in Eshflow</a></p>`,
      });
    } catch (error) {
      logger.error({ emailType: type, providerError: error.name }, 'Email delivery failed');
      throw new AppError(
        502,
        'EMAIL_DELIVERY_FAILED',
        'The email could not be sent. Please try again.',
      );
    }
    return {};
  }

  const resend = new Resend(env.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: env.EMAIL_FROM,
    to,
    subject,
    text: `${text}\n\n${actionUrl}\n\nThis link expires at ${expiresAt.toISOString()}. If you did not request it, ignore this email.`,
    html: `<p>${text}</p><p><a href="${actionUrl}">Continue in Eshflow</a></p><p>This link expires at ${expiresAt.toISOString()}. If you did not request it, ignore this email.</p>`,
  });

  if (error) {
    logger.error({ emailType: type, providerError: error.name }, 'Email delivery failed');
    throw new AppError(
      502,
      'EMAIL_DELIVERY_FAILED',
      'The email could not be sent. Please try again.',
    );
  }

  return {};
}

// Notification emails are informational (no token), unlike auth emails.
export async function sendNotificationEmail({ to, subject, text, url }) {
  if (env.EMAIL_PROVIDER === 'disabled') {
    logger.info(
      { emailProvider: 'disabled', emailType: 'notification' },
      'Notification email skipped',
    );
    return {};
  }

  if (env.EMAIL_PROVIDER === 'smtp') {
    try {
      await getSmtpTransport().sendMail({
        from: env.MAIL_FROM || env.EMAIL_FROM,
        to,
        subject,
        text: `${text}\n\nOpen Eshflow: ${url}`,
        html: `<p>${text}</p><p><a href="${url}">Open Eshflow</a></p>`,
      });
    } catch (error) {
      logger.error({ emailType: 'notification', providerError: error.name }, 'Email delivery failed');
      throw new AppError(
        502,
        'EMAIL_DELIVERY_FAILED',
        'The email could not be sent. Please try again.',
      );
    }
    return {};
  }

  const resend = new Resend(env.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: env.EMAIL_FROM,
    to,
    subject,
    text: `${text}\n\nOpen Eshflow: ${url}`,
    html: `<p>${text}</p><p><a href="${url}">Open Eshflow</a></p>`,
  });

  if (error) {
    logger.error({ emailType: 'notification', providerError: error.name }, 'Email delivery failed');
    throw new AppError(
      502,
      'EMAIL_DELIVERY_FAILED',
      'The email could not be sent. Please try again.',
    );
  }

  return {};
}
