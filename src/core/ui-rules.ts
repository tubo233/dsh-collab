import type { NodeKind, NodeStatus, RunState, TaskType } from './types.js';

export type UiTypeKey = 'plan' | 'impl' | 'test' | 'review' | 'docs' | 'check' | 'human';

export interface NodeVisualSpec {
  className: 'idle' | 'run' | 'wait' | 'human' | 'done' | 'fail' | 'skip';
  labelZh: string;
  labelEn: string;
  blink: boolean;
  badgeIcon: 'none' | 'hourglass' | 'hand' | 'broken-link' | 'check' | 'cross';
}

export function typeKeyOf(node: { kind: NodeKind; taskType: TaskType }): UiTypeKey {
  if (node.kind === 'check') return 'check';
  if (node.kind === 'human') return 'human';
  switch (node.taskType) {
    case 'planning':
    case 'research':
      return 'plan';
    case 'implementation':
    case 'frontend':
    case 'refactor':
    case 'mechanical':
      return 'impl';
    case 'testing':
    case 'debugging':
      return 'test';
    case 'review':
      return 'review';
    case 'docs':
      return 'docs';
  }
}

export function typeLabelZh(node: { kind: NodeKind; taskType: TaskType }): string {
  if (node.kind === 'check') return '命令检查';
  if (node.kind === 'human') return '人工确认';
  switch (node.taskType) {
    case 'planning':
      return '规划';
    case 'research':
      return '调研';
    case 'implementation':
      return '实现';
    case 'frontend':
      return '前端';
    case 'refactor':
      return '重构';
    case 'mechanical':
      return '批量调整';
    case 'testing':
      return '测试';
    case 'debugging':
      return '调试';
    case 'review':
      return '评审';
    case 'docs':
      return '文档';
  }
}

export function nodeVisual(status: NodeStatus, connected = true): NodeVisualSpec {
  switch (status) {
    case 'planned':
      return { className: 'idle', labelZh: '未开始', labelEn: 'Pending', blink: false, badgeIcon: 'none' };
    case 'ready':
      return { className: 'idle', labelZh: '就绪', labelEn: 'Ready', blink: false, badgeIcon: 'none' };
    case 'active':
      return { className: 'run', labelZh: '进行中', labelEn: 'Running', blink: connected, badgeIcon: 'none' };
    case 'verifying':
      return { className: 'run', labelZh: '验收中', labelEn: 'Checking', blink: connected, badgeIcon: 'none' };
    case 'merging':
      return { className: 'run', labelZh: '合并中', labelEn: 'Merging', blink: connected, badgeIcon: 'none' };
    case 'waiting_quota':
      return { className: 'wait', labelZh: '等额度恢复', labelEn: 'Waiting quota', blink: false, badgeIcon: 'hourglass' };
    case 'waiting_human':
      return { className: 'human', labelZh: '等你决定', labelEn: 'Needs you', blink: false, badgeIcon: 'hand' };
    case 'blocked':
      return { className: 'idle', labelZh: '被上游挡住', labelEn: 'Blocked', blink: false, badgeIcon: 'broken-link' };
    case 'succeeded':
      return { className: 'done', labelZh: '已完成', labelEn: 'Done', blink: false, badgeIcon: 'check' };
    case 'failed':
      return { className: 'fail', labelZh: '失败', labelEn: 'Failed', blink: false, badgeIcon: 'cross' };
    case 'skipped':
      return { className: 'skip', labelZh: '已跳过', labelEn: 'Skipped', blink: false, badgeIcon: 'none' };
    case 'cancelled':
      return { className: 'skip', labelZh: '已取消', labelEn: 'Cancelled', blink: false, badgeIcon: 'none' };
  }
}

export function agentInitials(name: string): string {
  const clean = name.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length === 0) return 'AG';
  if (clean.length === 1) return clean + '1';
  if (clean.startsWith('CODEX')) return 'CX';
  if (clean.startsWith('CLAUDE')) return 'CC';
  if (clean.startsWith('DSH')) return 'DS';
  if (clean.startsWith('GROK')) return 'GK';
  if (clean.startsWith('AGY')) return 'AG';
  if (clean.startsWith('QWEN')) return 'QW';
  if (clean.startsWith('OPENCODE')) return 'OC';
  if (clean.startsWith('GEMINI')) return 'GM';
  return clean.slice(0, 2);
}

export interface ThreeQuestionsSummary {
  whatDoing: string;
  whereStuck: string;
  needMe: string;
}

export function threeQuestions(run: RunState): ThreeQuestionsSummary {
  const nodes = run.plan.nodes.map((n) => ({ plan: n, rt: run.nodes[n.id] }));
  const running = nodes.filter((x) => x.rt && (x.rt.status === 'active' || x.rt.status === 'verifying' || x.rt.status === 'merging'));
  const waitingHuman = nodes.filter((x) => x.rt?.status === 'waiting_human');
  const waitingQuota = nodes.filter((x) => x.rt?.status === 'waiting_quota');
  const blocked = nodes.filter((x) => x.rt?.status === 'blocked');

  let whatDoing = '暂未开始执行';
  if (run.status === 'awaiting_approval') {
    whatDoing = '已生成方案，等待你审批';
  } else if (run.status === 'completed') {
    whatDoing = '所有步骤已完成并核验通过';
  } else if (run.status === 'awaiting_acceptance') {
    whatDoing = '已通过最终检查，等待你总验收';
  } else if (run.status === 'paused') {
    whatDoing = '已暂停全部执行';
  } else if (running.length > 0) {
    const names = running.slice(0, 2).map((x) => x.plan.title);
    whatDoing = running.length > 2 ? `${names.join('、')} 等 ${running.length} 步` : names.join('、');
  }

  let whereStuck = '没有卡住';
  if (waitingHuman.length > 0) {
    whereStuck = `${waitingHuman[0]!.plan.title}（等你决定）`;
  } else if (waitingQuota.length > 0) {
    const until = waitingQuota[0]!.rt?.quotaWaitUntil;
    whereStuck = until ? `等待额度恢复（最晚 ${until.slice(11, 16)}）` : '等待额度恢复';
  } else if (blocked.length > 0) {
    whereStuck = `${blocked.length} 步被上游失败挡住`;
  }

  let needMe = '不用';
  if (run.status === 'awaiting_approval') {
    needMe = '需要，请审核并批准方案';
  } else if (run.status === 'awaiting_acceptance') {
    needMe = '需要，请确认最终成果';
  } else if (waitingHuman.length > 0) {
    needMe = `需要，去处理（${waitingHuman.length} 项）`;
  } else {
    const nextHuman = nodes.find((x) => x.plan.humanGate && x.rt?.status !== 'succeeded');
    if (nextHuman) needMe = `稍后到「${nextHuman.plan.title}」时需确认`;
  }

  return { whatDoing, whereStuck, needMe };
}
