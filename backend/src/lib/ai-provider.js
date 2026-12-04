import { env } from '../config/env.js';
import { AppError } from '../errors/app-error.js';
import { logger } from '../config/logger.js';

// A thin REST layer over the two providers we support, so the assistant code
// never has to know which one is configured. Both speak function calling with
// the same shape once the request and response are mapped.
//
// The transcript handed to runModelTurn is provider-neutral:
//   { role: 'user', text }
//   { role: 'assistant', text }
//   { role: 'assistant', toolCalls: [{ id, name, args }] }
//   { role: 'tool', callId, name, result }

const REQUEST_TIMEOUT_MS = 30_000;

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const OPENAI_BASE = 'https://api.openai.com/v1/chat/completions';

function toGeminiContents(messages) {
  const contents = [];
  let systemText = null;

  messages.forEach((message) => {
    if (message.role === 'system') {
      systemText = message.text;
      return;
    }
    if (message.role === 'user') {
      contents.push({ role: 'user', parts: [{ text: message.text }] });
      return;
    }
    if (message.role === 'assistant') {
      const parts = [];
      if (message.text) parts.push({ text: message.text });
      (message.toolCalls ?? []).forEach((call) => {
        parts.push({ functionCall: { name: call.name, args: call.args ?? {} } });
      });
      contents.push({ role: 'model', parts });
      return;
    }
    // Gemini answers function calls as a user turn carrying the response part.
    contents.push({
      role: 'user',
      parts: [{ functionResponse: { name: message.name, response: message.result ?? {} } }],
    });
  });

  return { contents, systemText };
}

function readGeminiReply(payload) {
  const parts = payload?.candidates?.[0]?.content?.parts ?? [];
  const text = parts
    .map((part) => part.text ?? '')
    .join('')
    .trim();
  const toolCalls = parts
    .filter((part) => part.functionCall?.name)
    .map((part, index) => ({
      id: `call_${index}`,
      name: part.functionCall.name,
      args: part.functionCall.args ?? {},
    }));

  return {
    text,
    toolCalls,
    usage: {
      promptTokens: payload?.usageMetadata?.promptTokenCount ?? 0,
      completionTokens: payload?.usageMetadata?.candidatesTokenCount ?? 0,
    },
  };
}

async function callGemini({ messages, tools }) {
  const { contents, systemText } = toGeminiContents(messages);

  const body = {
    contents,
    generationConfig: { temperature: 0.2, maxOutputTokens: 2048 },
  };
  if (systemText) body.systemInstruction = { parts: [{ text: systemText }] };
  if (tools.length) {
    body.tools = [
      {
        functionDeclarations: tools.map(({ name, description, parameters }) => ({
          name,
          description,
          parameters,
        })),
      },
    ];
  }

  const response = await fetch(`${GEMINI_BASE}/${env.AI_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': env.AI_API_KEY },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw providerError('google', response.status, await safeText(response));
  }
  return readGeminiReply(await response.json());
}

function toOpenAiMessages(messages) {
  return messages.flatMap((message) => {
    if (message.role === 'system' || message.role === 'user') {
      return [{ role: message.role, content: message.text }];
    }
    if (message.role === 'assistant') {
      return [
        {
          role: 'assistant',
          content: message.text || null,
          ...(message.toolCalls?.length
            ? {
                tool_calls: message.toolCalls.map((call) => ({
                  id: call.id,
                  type: 'function',
                  function: { name: call.name, arguments: JSON.stringify(call.args ?? {}) },
                })),
              }
            : {}),
        },
      ];
    }
    return [
      {
        role: 'tool',
        tool_call_id: message.callId,
        content: JSON.stringify(message.result ?? {}),
      },
    ];
  });
}

async function callOpenAi({ messages, tools }) {
  const body = {
    model: env.AI_MODEL,
    messages: toOpenAiMessages(messages),
    temperature: 0.2,
    max_tokens: 2048,
  };
  if (tools.length) {
    body.tools = tools.map(({ name, description, parameters }) => ({
      type: 'function',
      function: { name, description, parameters },
    }));
    body.tool_choice = 'auto';
  }

  const response = await fetch(OPENAI_BASE, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${env.AI_API_KEY}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw providerError('openai', response.status, await safeText(response));
  }

  const payload = await response.json();
  const message = payload?.choices?.[0]?.message ?? {};
  const toolCalls = (message.tool_calls ?? []).map((call) => ({
    id: call.id,
    name: call.function.name,
    args: parseArguments(call.function.arguments),
  }));

  return {
    text: (message.content ?? '').trim(),
    toolCalls,
    usage: {
      promptTokens: payload?.usage?.prompt_tokens ?? 0,
      completionTokens: payload?.usage?.completion_tokens ?? 0,
    },
  };
}

function parseArguments(raw) {
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    // A truncated argument blob is the model's problem to redo, not ours to
    // guess at; an empty object surfaces as a clear "missing fields" result.
    logger.warn({ rawLength: raw.length }, 'Assistant tool arguments were not valid JSON');
    return {};
  }
}

function providerError(provider, status, detail) {
  logger.error({ aiProvider: provider, status, detail }, 'Assistant provider call failed');
  return new AppError(
    502,
    'AI_PROVIDER_ERROR',
    'The assistant could not reach its model. Please try again shortly.',
    { provider, status },
  );
}

async function safeText(response) {
  // Bodies from these APIs can echo request metadata, so only a short prefix
  // is logged and the key never appears in it.
  const text = await response.text().catch(() => '');
  return text.slice(0, 300);
}

export function assistantEnabled() {
  return env.AI_PROVIDER !== 'disabled';
}

export async function runModelTurn({ messages, tools }) {
  if (!assistantEnabled()) {
    throw new AppError(503, 'AI_DISABLED', 'The assistant is not configured on this server yet.');
  }

  const call = env.AI_PROVIDER === 'openai' ? callOpenAi : callGemini;
  return call({ messages, tools });
}
