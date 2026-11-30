import type { CollabService } from '../runtime/collab-service.js';
import type { DshAgent, DshHostContext } from '../types/dsh-host.js';
export declare function registerCollabTools(ctx: DshHostContext, service: CollabService, isWorker: (a: DshAgent) => boolean): () => void;
