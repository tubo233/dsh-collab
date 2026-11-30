import type { ErrorKind } from '../core/types.js';
import type { NormalizedWorkerEvent, WorkerDriver, WorkerSession, WorkerSessionSpec } from './types.js';

export interface FakeBehavior {
  delayMs?: number;
  events?: NormalizedWorkerEvent[];
  failWith?: { errorKind: ErrorKind; message: string };
  writeHandoff?: (spec: WorkerSessionSpec) => Promise<void> | void;
  exitCode?: number;
}

export type FakeBehaviorResolver = (spec: WorkerSessionSpec) => FakeBehavior | undefined;

export class FakeWorkerDriver implements WorkerDriver {
  readonly id = 'fake';
  readonly supportsSteer = true;
  readonly startCalls: WorkerSessionSpec[] = [];
  private behaviors = new Map<string, FakeBehavior[]>();
  private resolver?: FakeBehaviorResolver;

  constructor(resolver?: FakeBehaviorResolver) {
    this.resolver = resolver;
  }

  private defaultBehavior: FakeBehavior = {
    delayMs: 10,
    events: [
      { kind: 'thinking_delta', text: '正在分析任务书并准备修改方案' },
      { kind: 'tool_call', toolName: 'edit_file', argsSummary: 'update target' },
      { kind: 'usage', inputTokens: 1200, cachedInputTokens: 600, outputTokens: 320 },
      { kind: 'turn_end', exitCode: 0, summary: '已完成任务要求' },
    ],
    exitCode: 0,
  };

  enqueueBehavior(nodeId: string, behavior: FakeBehavior): void {
    const arr = this.behaviors.get(nodeId) ?? [];
    arr.push(behavior);
    this.behaviors.set(nodeId, arr);
  }

  async start(spec: WorkerSessionSpec, signal: AbortSignal): Promise<WorkerSession> {
    this.startCalls.push(spec);
    const dynamic = this.resolver?.(spec);
    const queue = this.behaviors.get(spec.nodeId);
    const behavior = dynamic ?? (queue && queue.length > 0 ? queue.shift()! : this.defaultBehavior);

    let aborted = false;
    const steeredMessages: string[] = [];

    const events: AsyncIterable<NormalizedWorkerEvent> = {
      async *[Symbol.asyncIterator]() {
        const delay = behavior.delayMs ?? 10;
        if (delay > 0) {
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, delay);
            signal.addEventListener('abort', () => {
              clearTimeout(timer);
              aborted = true;
              resolve();
            }, { once: true });
          });
        }
        if (aborted) {
          yield { kind: 'error', errorKind: 'crash', message: 'aborted' };
          return;
        }
        if (behavior.writeHandoff) {
          await behavior.writeHandoff(spec);
        }
        if (behavior.failWith) {
          yield { kind: 'error', errorKind: behavior.failWith.errorKind, message: behavior.failWith.message };
          return;
        }
        for (const ev of behavior.events ?? []) {
          yield ev;
        }
        if (steeredMessages.length > 0) {
          yield { kind: 'message_delta', text: `收到补充要求：${steeredMessages.join('; ')}` };
        }
        if (!behavior.events?.some((e) => e.kind === 'turn_end')) {
          yield { kind: 'turn_end', exitCode: behavior.exitCode ?? 0, summary: 'Fake completed' };
        }
      },
    };

    return {
      sessionId: `fake-sess-${spec.attemptId}`,
      events,
      async steer(text: string) {
        steeredMessages.push(text);
        return { delivered: true, mode: 'steered' };
      },
      async interrupt() {
        aborted = true;
      },
      async dispose() {
        aborted = true;
      },
    };
  }
}
