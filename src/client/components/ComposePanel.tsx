import type { ModelCatalogEntry } from '../../core/types.js';
import type { DshLocaleTranslator } from '../../types/dsh-client.js';

export function ComposePanel(props: {
  t: DshLocaleTranslator;
  catalog: readonly ModelCatalogEntry[];
}) {
  const readyModels = props.catalog.filter((c) => c.credentialReady);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="dsh-collab-card">
        <strong style={{ fontSize: 15 }}>{props.t('empty.title')}</strong>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-2)' }}>
          {props.t('empty.desc')}
        </p>
        <div className="dsh-collab-cmd">
          /collab 重构认证模块并补充集成测试
        </div>
      </div>

      <div className="dsh-collab-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong>本机可用执行模型（{readyModels.length} / {props.catalog.length}）</strong>
          <span style={{ fontSize: 12, color: 'var(--text-3)' }}>内置模型与外部 CLI 协同调度</span>
        </div>
        {props.catalog.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--text-3)' }}>正在扫描本机工具与内置模型目录…</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {props.catalog.map((m) => (
              <div
                key={`${m.agent}:${m.provider}:${m.model}`}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: 12,
                  borderTop: '1px solid var(--border)',
                  paddingTop: 6,
                }}
              >
                <div>
                  <strong>{m.displayName}</strong>
                  <span style={{ marginLeft: 8, color: 'var(--text-3)' }}>
                    {m.isDshNative ? '内置模型' : '外部 CLI'} · {m.provider}
                  </span>
                </div>
                <span style={{ color: m.credentialReady ? 'var(--ok)' : 'var(--text-3)' }}>
                  {m.credentialReady ? '就绪' : '未就绪'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
