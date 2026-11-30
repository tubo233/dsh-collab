import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DSH_PEER_STUBS = {
  '@deepseek-ai/dsh-llm': `
    export function createUserMessage(input) {
      return { role: 'user', content: input?.content ?? [], source: input?.source ?? {} };
    }
    export function ReasoningEffortId(id) {
      return String(id);
    }
  `,
  '@deepseek-ai/dsh-tools': `
    export function defineTool(def) {
      return def;
    }
  `,
  '@deepseek-ai/dsh-credentials': `
    export function credentialRef(name) {
      return { kind: 'credentialRef', name };
    }
    export function credentialKey(scope, id) {
      return { kind: 'credentialKey', scope, id };
    }
  `,
  '@deepseek-ai/schemastery': `
    const makeNode = (base = {}) => {
      const node = { ...base };
      node.default = (v) => makeNode({ ...base, defaultValue: v });
      node.min = (n) => makeNode({ ...base, min: n });
      node.required = () => makeNode({ ...base, isRequired: true });
      node.description = (d) => makeNode({ ...base, description: d });
      return node;
    };
    const z = {
      object: (shape) => makeNode({ type: 'object', shape }),
      string: () => makeNode({ type: 'string' }),
      boolean: () => makeNode({ type: 'boolean' }),
      natural: () => makeNode({ type: 'natural' }),
      number: () => makeNode({ type: 'number' }),
      union: (variants) => makeNode({ type: 'union', variants }),
      const: (val) => makeNode({ type: 'const', value: val }),
      array: (item) => makeNode({ type: 'array', item }),
      dict: (val) => makeNode({ type: 'dict', val }),
    };
    export default z;
  `,
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      specifier.endsWith('.js') &&
      context.parentURL?.startsWith('file://')
    ) {
      const parentPath = fileURLToPath(context.parentURL);
      const tsCandidate = new URL(specifier.slice(0, -3) + '.ts', pathToFileURL(parentPath));
      if (existsSync(tsCandidate)) {
        return nextResolve(tsCandidate.href, context);
      }
      const tsxCandidate = new URL(specifier.slice(0, -3) + '.tsx', pathToFileURL(parentPath));
      if (existsSync(tsxCandidate)) {
        return nextResolve(tsxCandidate.href, context);
      }
    }
    if (Object.hasOwn(DSH_PEER_STUBS, specifier)) {
      try {
        return nextResolve(specifier, context);
      } catch {
        return {
          shortCircuit: true,
          url: `data:text/javascript,${encodeURIComponent(DSH_PEER_STUBS[specifier])}`,
        };
      }
    }
    return nextResolve(specifier, context);
  },
});
