// The only generative model used by GoPorted Ask. No provider fallback.
export const CLAUDE_MODEL = 'claude-sonnet-5-6';
export function claudeConfigured(): boolean {
  return process.env.CHAT_MODEL?.trim() === CLAUDE_MODEL;
}
