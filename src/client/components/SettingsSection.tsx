import { useState } from 'react';
import { importCcSwitchAction, importLeaderboardAction } from '../store.js';

export function SettingsSection() {
  const [lbJson, setLbJson] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [ccCount, setCcCount] = useState<number | null>(null);

  return (
    <div className="dsh-collab-root" style={{ padding: 12, gap: 12 }}>
      <div className="dsh-collab-card">
        <strong style={{ fontSize: 15 }}>DSH 多智能体协作 · 扩展与数据源设置</strong>
        <p style={{ margin: 0, fontSize: 12, color: 'var(--text-2)' }}>
          所有凭证由系统凭证库安全保管；此处仅读取与保存非密钥元数据与排行榜基准数据。
        </p>
      </div>

      <div className="dsh-collab-card">
        <strong>兼容外部工具配置扫描</strong>
        <p style={{ margin: 0, fontSize: 12, color: 'var(--text-2)' }}>
          只读导入本地扩展配置的名称、接口地址与默认模型名，绝不读取或复制 API 密钥。
        </p>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            type="button"
            className="dsh-collab-btn-primary"
            onClick={async () => {
              const res = await importCcSwitchAction();
              if (res.ok) {
                setCcCount(res.count ?? 0);
                setStatusMsg(`已导入 ${res.count ?? 0} 条非密钥端点元数据`);
              } else {
                setStatusMsg(res.error ?? '扫描失败');
              }
            }}
          >
            扫描导入元数据
          </button>
          {ccCount !== null && <span style={{ fontSize: 12, color: 'var(--ok)' }}>已发现 {ccCount} 条</span>}
        </div>
      </div>

      <div className="dsh-collab-card">
        <strong>离线导入模型能力排行榜（JSON）</strong>
        <textarea
          rows={4}
          className="dsh-collab-input"
          placeholder="粘贴 Artificial Analysis 或自定义排行榜 JSON 快照…"
          value={lbJson}
          onChange={(e) => setLbJson(e.target.value)}
        />
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            type="button"
            className="dsh-collab-btn-primary"
            disabled={!lbJson.trim()}
            onClick={async () => {
              const res = await importLeaderboardAction(lbJson);
              setStatusMsg(res.ok ? `已更新 ${res.count ?? 0} 条模型榜单记录` : res.error ?? '导入失败');
              if (res.ok) setLbJson('');
            }}
          >
            导入榜单数据
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="dsh-collab-ticker" role="status">
          {statusMsg}
        </div>
      )}
    </div>
  );
}
