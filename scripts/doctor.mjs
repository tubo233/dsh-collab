#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

function checkBin(cmd, args = ['--version']) {
  try {
    const out = execFileSync(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: 3000 }).trim();
    return { ok: true, output: out.split(/\r?\n/)[0] ?? '' };
  } catch (err) {
    return { ok: false, output: err instanceof Error ? err.message : String(err) };
  }
}

console.log('=== dsh-collab-doctor ===');
console.log(`Platform : ${process.platform} (${process.arch})`);
console.log(`Node.js  : ${process.version}`);
console.log(`Git      : ${checkBin('git').output}`);

const dshProfile = join(homedir(), '.dsh', 'profiles', 'desktop');
console.log(`DSH Dir  : ${dshProfile} (${existsSync(dshProfile) ? 'exists' : 'not created'})`);

const cliBins = ['codex', 'claude', 'grok', 'agy', 'qwen', 'opencode', 'gemini', 'pi', 'dsh'];
for (const bin of cliBins) {
  const res = checkBin(bin);
  console.log(`CLI ${bin.padEnd(8)} : ${res.ok ? `OK (${res.output})` : 'Not found / unavailable'}`);
}
