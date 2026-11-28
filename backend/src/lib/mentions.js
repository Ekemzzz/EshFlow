// Mentions use the @email syntax so they map unambiguously to workspace
// members. The frontend autocomplete inserts exactly this form.
const mentionPattern = /@([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/gi;

export function parseMentionEmails(body) {
  const emails = new Set();
  for (const match of body.matchAll(mentionPattern)) {
    emails.add(match[1].toLowerCase());
  }
  return [...emails];
}
