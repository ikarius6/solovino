import type Groq from 'groq-sdk';

type ChatCompletionTool = Groq.Chat.ChatCompletionTool;

/**
 * Tool definitions for Groq function calling.
 * The LLM uses these to decide when to invoke external tools.
 */
export const chatTools: ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'web_search',
      description:
        'Search the internet for current, real-time, or recent information. ' +
        'Use this when the user asks about recent events, news, current prices, ' +
        'weather, live scores, or any topic where your training data might be outdated.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'The search query to look up on the internet',
          },
        },
        required: ['query'],
      },
    },
  },
];
