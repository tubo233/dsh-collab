import type { CollabService } from '../runtime/collab-service.js';
import type { DshHostContext } from '../types/dsh-host.js';
export declare function registerCollabWebRoutes(ctx: DshHostContext, service: CollabService): () => void;
