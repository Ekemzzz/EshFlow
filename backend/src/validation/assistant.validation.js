import { z } from 'zod';

// The transcript is held in the browser, so it arrives with every request and
// has to be bounded here: twelve turns is far more context than the model can
// use, and each turn is capped so a pasted log cannot become the prompt.
const CHAT_ROLES = ['user', 'assistant'];

const historyTurn = z.object({
  role: z.enum(CHAT_ROLES),
  text: z.string().trim().min(1).max(2000),
});

export const assistantMessageSchema = z.object({
  message: z.string().trim().min(1).max(500),
  history: z.array(historyTurn).max(12).default([]),
});
