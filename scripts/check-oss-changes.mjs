#!/usr/bin/env node
/**
 * Detect changes to the libraries that ship in the Mask & Unmask distribution
 * between the last release tag and the current commit, and post (or update)
 * a notice on the open release-please pull request.
 *
 * "Shipped" follows scripts/copy-runtime-licenses.mjs:
 *   - every lockfile package that is not marked `dev: true`
 *   - tailwindcss and lightningcss (their code survives into the generated CSS)
 *   - license files bundled from this repository (licenses/)
 *
 * Version-only updates of VERSION_UPDATE_EXEMPT packages (our own data package
 * @digi-garden/circlenote-tools) are listed for information but do not require
 * a new page; adding or removing them still does.
 *
 * When something changed, the official site needs a new version-specific
 * OSS license page (digi-garden.com/licenses/mask-unmask/vX.Y.Z/).
 *
 * Usage (in GitHub Actions, with GH_TOKEN set):
 *   node scripts/check-oss-changes.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export const BUILD_TIME_SHIPPED = ['tailwindcss', 'lightningcss'];
export const COMMENT_MARKER = '<!-- oss-license-check -->';
/**
 * Packages whose version-only updates do not require a new OSS license page.
 * @digi-garden/circlenote-tools is digi-garden's own MIT data package (the
 * CircleNote tool list) and is updated every time a tool is published.
 * Adding or removing it still requires a page.
 */
export const VERSION_UPDATE_EXEMPT = ['@digi-garden/circlenote-tools'];
const LICENSE_PAGE_BASE = 'https://digi-garden.com/licenses/mask-unmask';

/**
 * @param {any} lock parsed package-lock.json
 * @returns {Map<string, string>} package path (without leading node_modules/) -> version
 */
export function shippedPackages(lock) {
  const result = new Map();
  for (const [path, metadata] of Object.entries(lock?.packages ?? {})) {
    if (!path.startsWith('node_modules/')) continue;
    const name = path.slice('node_modules/'.length);
    const shipped = metadata?.dev !== true || BUILD_TIME_SHIPPED.includes(name);
    if (!shipped) continue;
    result.set(name, typeof metadata?.version === 'string' ? metadata.version : 'unknown');
  }
  return result;
}

/**
 * @param {any} baseLock
 * @param {any} headLock
 */
export function diffShippedPackages(baseLock, headLock) {
  const base = shippedPackages(baseLock);
  const head = shippedPackages(headLock);
  const added = [];
  const removed = [];
  const changed = [];
  const exemptChanged = [];
  for (const [name, version] of head) {
    if (!base.has(name)) added.push({ name, version });
    else if (base.get(name) !== version) {
      const change = { name, from: base.get(name), to: version };
      if (VERSION_UPDATE_EXEMPT.includes(name)) exemptChanged.push(change);
      else changed.push(change);
    }
  }
  for (const [name, version] of base) {
    if (!head.has(name)) removed.push({ name, version });
  }
  const byName = (a, b) => a.name.localeCompare(b.name);
  return {
    added: added.sort(byName),
    removed: removed.sort(byName),
    changed: changed.sort(byName),
    exemptChanged: exemptChanged.sort(byName),
  };
}

/**
 * Whether a new license page is needed (exemptChanged is not counted).
 * @param {{added: any[], removed: any[], changed: any[]}} diff
 */
export function hasPackageChanges(diff) {
  return diff.added.length + diff.removed.length + diff.changed.length > 0;
}

/**
 * Extract X.Y.Z from a release-please PR title such as "chore: release v1.0.2".
 * @param {string} title
 */
export function versionFromTitle(title) {
  const match = /v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\s*$/.exec(title ?? '');
  return match ? match[1] : null;
}

/**
 * @param {{ diff: ReturnType<typeof diffShippedPackages>, licenseFilesChanged: boolean, baseTag: string, nextVersion: string | null }} input
 */
export function renderComment({ diff, licenseFilesChanged, baseTag, nextVersion }) {
  const lines = [COMMENT_MARKER];
  const changed = hasPackageChanges(diff) || licenseFilesChanged;
  const versionLabel = nextVersion ? `v${nextVersion}` : '次のバージョン';
  const exemptLines = (diff.exemptChanged ?? []).length > 0
    ? [
        '',
        '次のライブラリは版だけが変わっています。自前のデータのパッケージのため、これだけではページの追加は不要です：',
        ...diff.exemptChanged.map(({ name, from, to }) => `- \`${name}\` ${from} → ${to}`),
      ]
    : [];

  if (!changed) {
    lines.push(
      '### OSSライセンスページ：追加は不要です',
      '',
      `${baseTag} から、配信物に含まれるライブラリとライセンスファイルは変わっていません。`,
      ...exemptLines,
    );
    return lines.join('\n') + '\n';
  }

  lines.push(
    '### ⚠ OSSライセンスページの追加が必要です',
    '',
    `このリリースでは、配信物に含まれるライブラリ（またはライセンスファイル）が ${baseTag} から変わっています。`,
    `マージする前に、公式サイトに ${versionLabel} のページを追加してください。`,
    '',
    nextVersion ? `- 追加するページ：${LICENSE_PAGE_BASE}/v${nextVersion}/` : `- 追加するページ：${LICENSE_PAGE_BASE}/vX.Y.Z/`,
    '',
  );
  if (diff.changed.length > 0) {
    lines.push('| ライブラリ | 変更前 | 変更後 |', '| --- | --- | --- |');
    for (const { name, from, to } of diff.changed) lines.push(`| \`${name}\` | ${from} | ${to} |`);
    lines.push('');
  }
  if (diff.added.length > 0) {
    lines.push('追加：', ...diff.added.map(({ name, version }) => `- \`${name}\` ${version}`), '');
  }
  if (diff.removed.length > 0) {
    lines.push('削除：', ...diff.removed.map(({ name, version }) => `- \`${name}\` ${version}`), '');
  }
  if (licenseFilesChanged) {
    lines.push('- リポジトリ内の `licenses/` が変わっています（同梱フォントなどのライセンス）。', '');
  }
  if (exemptLines.length > 0) {
    lines.push(...exemptLines.slice(1), '');
  }
  lines.push(
    '判定基準は `scripts/copy-runtime-licenses.mjs` と同じです（devDependencies 以外の全パッケージと、tailwindcss・lightningcss）。',
  );
  return lines.join('\n') + '\n';
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

function gh(...args) {
  return execFileSync('gh', args, { encoding: 'utf8' }).trim();
}

function appendStepSummary(markdown) {
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown + '\n');
}

// The rebuilt history starts with a verified v1.0.2 snapshot, without old tags.
const initialSnapshot = '5b50f2353f7c0f7ac9f6c66a06778561b379a26f';

export function comparisonBase(run = git) {
  const tags = run('tag', '--list', 'v[0-9]*');
  if (tags) {
    return run('describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*', 'HEAD');
  }
  if (run('rev-parse', '--is-shallow-repository') !== 'false' ||
      run('rev-list', '--max-parents=0', 'HEAD') !== initialSnapshot ||
      JSON.parse(run('show', 'HEAD:.release-please-manifest.json'))['.'] !== '1.0.2') {
    throw new Error('No verified release baseline. Check history, tags and manifest.');
  }
  return initialSnapshot;
}

function runCli() {
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo) throw new Error('GITHUB_REPOSITORY is not set');

  const prs = JSON.parse(
    gh('pr', 'list', '--repo', repo, '--state', 'open', '--label', 'autorelease: pending', '--json', 'number,title'),
  );
  if (prs.length === 0) {
    const message = 'リリース用のPRが開いていないため、OSSライセンスの確認は行いませんでした。';
    console.log(message);
    appendStepSummary(message);
    return;
  }
  const pr = prs[0];

  const baseTag = comparisonBase();
  const baseLock = JSON.parse(git('show', `${baseTag}:package-lock.json`));
  const headLock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
  const diff = diffShippedPackages(baseLock, headLock);
  const licenseFilesChanged = git('diff', '--name-only', baseTag, 'HEAD', '--', 'licenses/') !== '';
  const body = renderComment({ diff, licenseFilesChanged, baseTag, nextVersion: versionFromTitle(pr.title) });

  console.log(body);
  appendStepSummary(body);

  // One JSON object per line, so that --paginate output stays parseable across pages.
  const comments = gh('api', `repos/${repo}/issues/${pr.number}/comments`, '--paginate', '--jq', '.[] | {id, body} | @json')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  const existing = comments.find((comment) => comment.body?.startsWith(COMMENT_MARKER));
  if (existing) {
    gh('api', '--method', 'PATCH', `repos/${repo}/issues/comments/${existing.id}`, '-f', `body=${body}`);
  } else {
    gh('api', '--method', 'POST', `repos/${repo}/issues/${pr.number}/comments`, '-f', `body=${body}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
