import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
    }
    return nextResolve(specifier, context);
  },
});
