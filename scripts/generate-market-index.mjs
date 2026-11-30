import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

// Compact, deterministic SVG icon (< 2 KiB encoded, well under MAX_INLINE_ICON_BYTES 32 KiB)
const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="14" fill="#172033"/>
  <circle cx="18" cy="20" r="6" fill="#60A5FA"/>
  <circle cx="46" cy="20" r="6" fill="#34D399"/>
  <circle cx="32" cy="46" r="6" fill="#A78BFA"/>
  <path d="M23 23L30 41M41 23L34 41M24 20H40" stroke="#CBD5E1" stroke-width="2.5" stroke-linecap="round"/>
</svg>`;
const iconDataUrl = `data:image/svg+xml;base64,${Buffer.from(ICON_SVG, 'utf8').toString('base64')}`;

const publishTimestamp = Math.floor(Date.now() / 1000);

const index = {
  format: 1,
  title: {
    en: 'DSH Collab Market',
    zh: 'DSH 多智能体协作插件源',
  },
  description: {
    en: 'Official distribution index for @tubo233/dsh-collab.',
    zh: '@tubo233/dsh-collab 官方插件市场索引源。',
  },
  metadata: {
    categories: {
      orchestration: {
        title: {
          en: 'Multi-Agent Orchestration',
          zh: '多智能体编排',
        },
      },
    },
    labels: {
      isolated: {
        title: {
          en: 'Worktree Isolated',
          zh: '工作区隔离',
        },
      },
      'zero-deps': {
        title: {
          en: 'Zero Runtime Deps',
          zh: '零运行时依赖',
        },
      },
    },
    sortKeys: {},
  },
  plugins: [
    {
      name: pkg.name,
      title: {
        en: 'DSH Collab — Multi-Agent & Model Workbench',
        zh: 'DSH 多智能体与模型协同工作台',
      },
      description: {
        en: pkg.description,
        zh: '将当前 DSH 对话变为宿主主持人：混合编排内置大模型与本机编码 CLI，支持独立工作区原子合入与实时可视化。',
      },
      icon: iconDataUrl,
      author: typeof pkg.author === 'string' ? pkg.author : pkg.author?.name ?? 'wangbo',
      homepage: pkg.homepage ?? 'https://github.com/tubo233/dsh-collab#readme',
      repository: {
        url: 'https://github.com/tubo233/dsh-collab',
      },
      metadata: {
        category: 'orchestration',
        keywords: pkg.keywords ?? ['dsh', 'dsh-plugin', 'multi-agent'],
        labels: ['isolated', 'zero-deps'],
        sortKeys: {},
      },
      versions: [
        {
          version: pkg.version,
          publishTimestamp,
          source: {
            type: 'npm',
            registry: pkg.publishConfig?.registry ?? 'https://registry.npmjs.org/',
          },
          engines: {
            dsh: pkg.engines?.dsh ?? '>=0.2.1-rc.1',
          },
        },
      ],
    },
  ],
};

const outPath = join(root, 'market-index.json');
writeFileSync(outPath, JSON.stringify(index, null, 2) + '\n', 'utf8');
console.log(`Generated ${outPath} (format=1, version=${pkg.version}, ts=${publishTimestamp}).`);
