#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const skillRoot = path.resolve(__dirname, '..');
const TYPES = new Set(['architecture', 'workflow', 'sequence', 'dataflow', 'lifecycle']);
const SUBPROCESS_TIMEOUT_MS = 30000;

function usage() {
  return `Usage:
  kitt-diagram render <type> <input.json> [output.html] [--allow-crossings]
  kitt-diagram validate <type> <input.json> [--json] [--allow-crossings]
  kitt-diagram check <diagram.html> [--allow-crossings] [--allow-template]
  kitt-diagram examples [outDir]

Types:
  architecture, workflow, sequence, dataflow, lifecycle
`;
}

function fail(msg, code = 2) {
  console.error(msg);
  process.exit(code);
}

function rendererPath(type) {
  if (!TYPES.has(type)) {
    fail(`Unknown diagram type "${type}". Expected one of: ${[...TYPES].join(', ')}`);
  }
  return path.join(skillRoot, 'renderers', type, `render-${type}.mjs`);
}

function runNode(args, options = {}) {
  const res = spawnSync(process.execPath, args, {
    cwd: options.cwd || process.cwd(),
    encoding: 'utf8',
    stdio: options.stdio || 'inherit',
    timeout: options.timeout ?? SUBPROCESS_TIMEOUT_MS,
  });
  if (res.error) {
    return { status: 1, stdout: res.stdout || '', stderr: `${res.stderr || ''}\n${res.error.message}`.trim() };
  }
  return res;
}

function realPathOrResolve(p) {
  const abs = path.resolve(p);
  try { return fs.realpathSync(abs); } catch (_) { return abs; }
}

function readMetaOutput(inputPath) {
  try {
    const raw = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
    if (typeof raw?.meta?.output === 'string' && raw.meta.output.trim()) {
      return raw.meta.output.trim();
    }
  } catch (_) {
    // 交给下游渲染器报告精确 JSON 解析错误
  }
  return null;
}

function moveFileAtomic(src, dest) {
  const dir = path.dirname(dest);
  fs.mkdirSync(dir, { recursive: true });
  try {
    fs.renameSync(src, dest);
  } catch (err) {
    if (err && err.code === 'EXDEV') {
      const staged = path.join(dir, `.kitt-stage-${process.pid}-${Date.now()}.tmp`);
      try {
        fs.copyFileSync(src, staged);
        fs.renameSync(staged, dest);
        fs.unlinkSync(src);
      } catch (copyErr) {
        try { if (fs.existsSync(staged)) fs.unlinkSync(staged); } catch (_) {}
        throw copyErr;
      }
    } else {
      throw err;
    }
  }
}

function commandRender(args) {
  const allowCrossings = args.includes('--allow-crossings');
  const positional = args.filter((a) => !a.startsWith('-'));
  const [type, input, output] = positional;
  if (!type || !input) fail(usage());

  const absIn = path.resolve(input);
  const resolvedOutName = output || readMetaOutput(absIn) || `${type}.html`;
  const absOut = path.resolve(resolvedOutName);
  if (realPathOrResolve(absIn) === realPathOrResolve(absOut)) {
    fail(`Refusing to overwrite input file "${absIn}". Specify a different output HTML path.`, 2);
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kitt-diagram-render-'));
  const tmpOut = path.join(tmp, `${type}.html`);
  let exitCode = 0;

  try {
    const render = runNode([rendererPath(type), absIn, tmpOut], { stdio: 'pipe' });
    if (render.status !== 0) {
      if (render.stderr) process.stderr.write(render.stderr);
      if (render.stdout) process.stdout.write(render.stdout);
      exitCode = render.status ?? 1;
    } else {
      const checkArgs = [path.join(skillRoot, 'scripts/check-diagram.mjs'), tmpOut];
      if (allowCrossings) checkArgs.push('--allow-crossings');
      const check = runNode(checkArgs, { stdio: 'pipe' });
      if (check.status !== 0) {
        if (check.stdout) process.stdout.write(check.stdout);
        if (check.stderr) process.stderr.write(check.stderr);
        exitCode = check.status ?? 1;
      } else {
        moveFileAtomic(tmpOut, absOut);
        let suffix = '';
        try {
          const parsed = JSON.parse(check.stdout);
          if (parsed.waived) suffix = ' (WAIVED: --allow-crossings)';
        } catch (_) {}
        console.log(`${absOut}${suffix}`);
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  if (exitCode !== 0) process.exit(exitCode);
}

function commandCheck(args) {
  if (!args.length) fail(usage());
  const res = runNode([path.join(skillRoot, 'scripts/check-diagram.mjs'), ...args]);
  process.exit(res.status ?? 1);
}

function commandValidate(args) {
  const json = args.includes('--json');
  const allowCrossings = args.includes('--allow-crossings');
  const positional = args.filter((a) => !a.startsWith('-'));
  const [type, input] = positional;
  if (!type || !input) {
    if (json) {
      console.log(JSON.stringify({ ok: false, stage: 'args', error: 'Missing required <type> or <input.json>' }, null, 2));
      process.exit(2);
    }
    fail(usage());
  }
  if (!TYPES.has(type)) {
    const msg = `Unknown diagram type "${type}". Expected one of: ${[...TYPES].join(', ')}`;
    if (json) {
      console.log(JSON.stringify({ ok: false, stage: 'args', type, error: msg }, null, 2));
      process.exit(2);
    }
    fail(msg);
  }

  const absIn = path.resolve(input);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kitt-diagram-val-'));
  const out = path.join(tmp, `${type}.html`);
  let exitCode = 0;

  try {
    const render = runNode([rendererPath(type), absIn, out], { stdio: 'pipe' });
    if (render.status !== 0) {
      exitCode = render.status ?? 1;
      if (json) {
        const errorText = [render.stderr, render.stdout].filter(Boolean).join('\n').trim() || 'Renderer failed';
        console.log(JSON.stringify({ ok: false, stage: 'render', type, input: absIn, error: errorText }, null, 2));
      } else {
        if (render.stderr) process.stderr.write(render.stderr);
        if (render.stdout) process.stdout.write(render.stdout);
      }
    } else {
      const checkArgs = [path.join(skillRoot, 'scripts/check-diagram.mjs'), out];
      if (allowCrossings) checkArgs.push('--allow-crossings');
      const check = runNode(checkArgs, { stdio: 'pipe' });
      if (check.status !== 0) {
        exitCode = check.status ?? 1;
        if (json) {
          try {
            const parsed = JSON.parse(check.stdout);
            console.log(JSON.stringify({
              ok: false,
              stage: 'check',
              type,
              input: absIn,
              ...(parsed.waived ? { waived: true } : {}),
              checks: parsed.checks,
            }, null, 2));
          } catch (_) {
            const errorText = [check.stderr, check.stdout].filter(Boolean).join('\n').trim() || 'Check failed';
            console.log(JSON.stringify({ ok: false, stage: 'check', type, input: absIn, error: errorText }, null, 2));
          }
        } else {
          if (check.stdout) process.stdout.write(check.stdout);
          if (check.stderr) process.stderr.write(check.stderr);
        }
      } else {
        const parsed = JSON.parse(check.stdout);
        const total = parsed.checks.length;
        if (json) {
          console.log(JSON.stringify({
            ok: true,
            type,
            input: absIn,
            ...(parsed.waived ? { waived: true } : {}),
            checks: parsed.checks,
          }, null, 2));
        } else {
          const suffix = parsed.waived ? ', WAIVED (--allow-crossings)' : '';
          console.log(`ok ${type} ${absIn} (${total}/${total} checks passed${suffix})`);
        }
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  if (exitCode !== 0) process.exit(exitCode);
}

function commandExamples(args) {
  const outDir = args[0] ? path.resolve(args[0]) : null;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kitt-diagram-ex-'));
  const targets = [
    ['architecture', 'news-ingest.architecture.json', 'news-ingest.architecture.html'],
    ['workflow', 'release-gate.workflow.json', 'release-gate.workflow.html'],
    ['sequence', 'auth-cache.sequence.json', 'auth-cache.sequence.html'],
    ['dataflow', 'event-lineage.dataflow.json', 'event-lineage.dataflow.html'],
    ['lifecycle', 'task-state.lifecycle.json', 'task-state.lifecycle.html'],
  ];
  let exitCode = 0;

  try {
    for (const [type, inFile, outFile] of targets) {
      const inPath = path.join(skillRoot, 'examples', inFile);
      const tmpOut = path.join(tmpDir, outFile);
      const render = runNode([rendererPath(type), inPath, tmpOut], { stdio: 'pipe' });
      if (render.status !== 0) {
        console.error(`Example failed [${type}]:\n${render.stderr || render.stdout}`);
        exitCode = render.status ?? 1;
        break;
      }
      const check = runNode([path.join(skillRoot, 'scripts/check-diagram.mjs'), tmpOut], { stdio: 'pipe' });
      if (check.status !== 0) {
        console.error(`Check failed [${type}]:\n${check.stdout || check.stderr}`);
        exitCode = check.status ?? 1;
        break;
      }
      const parsed = JSON.parse(check.stdout);
      const total = parsed.checks.length;
      if (outDir) {
        moveFileAtomic(tmpOut, path.join(outDir, outFile));
      }
      console.log(`ok ${type}: ${inFile} (${total}/${total} checks)`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  if (exitCode !== 0) process.exit(exitCode);
}

const [cmd, ...rest] = process.argv.slice(2);
switch (cmd) {
  case undefined:
  case '-h':
  case '--help':
  case 'help':
    console.log(usage());
    break;
  case 'render':
    commandRender(rest);
    break;
  case 'validate':
    commandValidate(rest);
    break;
  case 'check':
    commandCheck(rest);
    break;
  case 'examples':
    commandExamples(rest);
    break;
  default:
    fail(`Unknown command "${cmd}".\n\n${usage()}`);
}
