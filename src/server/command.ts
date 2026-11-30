import { createUserMessage } from '@deepseek-ai/dsh-llm';
import type { DshHostContext } from '../types/dsh-host.js';

export const COLLAB_COMMAND = 'collab';
const COLLAB_GESTURE = /^\/collab(?=$|[\t\n\r ])/u;

export function parseCollabGoalFromMessages(messages: ReadonlyArray<{ source?: { kind?: string }; content?: Array<{ type: string; text?: string }> }>): string | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (!msg || msg.source?.kind !== 'user') continue;
    for (const block of msg.content ?? []) {
      if (block.type !== 'text' || typeof block.text !== 'string') continue;
      const trimmed = block.text.trimStart();
      if (COLLAB_GESTURE.test(trimmed)) {
        return trimmed.slice(COLLAB_COMMAND.length + 1).trim();
      }
    }
  }
  return undefined;
}

export function installCollabCommands(ctx: DshHostContext): void {
  ctx.inject(['commands'], (cmdCtx) => {
    cmdCtx.effect(() => {
      if (!cmdCtx.commands) return;
      return cmdCtx.commands.register({
        name: COLLAB_COMMAND,
        description: 'Plan and orchestrate a task across local coding CLIs and DSH models',
        input: { hint: '<goal>' },
        handler(invocation) {
          const goal = invocation.rawInput.trim();
          if (goal === '') {
            return { kind: 'error', text: `Usage: /${COLLAB_COMMAND} <goal>` };
          }
          invocation.agent.followup(
            createUserMessage({
              content: [{ type: 'text', text: `/${COLLAB_COMMAND} ${goal}` }],
              source: { kind: 'user' },
            }),
          );
          return {
            kind: 'success',
            text: 'Collab coordinator activated — inspecting available agents and drafting plan.',
          };
        },
      });
    }, 'dsh-collab: slash command');
  });

  // Plain-text gesture boundary for headless / non-command surfaces
  ctx.effect(() => {
    return ctx.on('agent/pre-step', async (payload: { messages?: Array<{ source?: { kind?: string }; content?: Array<{ type: string; text?: string }> }> }, next: () => unknown) => {
      if (payload?.messages && parseCollabGoalFromMessages(payload.messages) !== undefined) {
        // Gesture recognized; host protocol section is already mounted and cache-stable
      }
      return next();
    });
  }, 'dsh-collab: gesture boundary');
}
