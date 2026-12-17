#!/usr/bin/env node
/**
 * MU-COMP-004/008: read-only inspection of two known Cloudflare Pages deployments.
 * No Cloudflare token, API write, changes to production, or synthetic user input.
 * Does NOT certify that a rollback itself succeeds.
 */
import { createHash } from 'node:crypto';

function candidate(prefix, label) {
  const deployment = process.env[prefix + '_DEPLOYMENT_ID'] ?? '';
  const commit = process.env[prefix + '_COMMIT'] ?? '';
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(deployment) ||
      !/^[a-f0-9]{40}$/.test(commit)) {
    throw new Error('Invalid or missing deployment ID or commit for ' + prefix);
  }
  return { label, deployment, commit,
    url: 'https://' + deployment.slice(0, 8) + '.mask-unmask.pages.dev/mask-unmask/' };
}
const candidates = [
  candidate('CURRENT', 'current-observed-production'),
  candidate('PREVIOUS', 'previous-successful-production'),
];
if (candidates[0].url === candidates[1].url) throw new Error('Distinct deployments required');

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
async function request(url) {
  const response = await fetch(url, {
    redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { Accept: 'text/html,application/javascript,text/css,*/*' },
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const data = Buffer.from(await response.arrayBuffer());
  if (!data.length) throw new Error('empty response');
  return { response, data };
}

let failures = 0;
for (const item of candidates) {
  const url = new URL(item.url);
  // Exact expected host: do not let configuration or redirects change the target.
  if (url.host !== item.deployment.slice(0, 8) + '.mask-unmask.pages.dev' ||
      url.pathname !== '/mask-unmask/' || url.protocol !== 'https:') {
    throw new Error('Candidate deployment URL mismatch: ' + item.label);
  }
  try {
    const { response, data } = await request(url);
    const html = data.toString('utf8');
    if (!/^text\/html/i.test(response.headers.get('content-type') ?? '')) {
      throw new Error('not an HTML page');
    }
    if (!/<title[^>]*>/i.test(html)) throw new Error('missing HTML title');
    if (!/Mask\s*(?:&|&amp;)\s*Unmask/i.test(html)) throw new Error('missing product title');
    // Look for hashed /assets JS, resolve against the deployment-local path.
    const js = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+\.js)["']/gi)]
      .map((match) => match[1])[0];
    if (!js) throw new Error('missing app script reference');
    const assetUrl = new URL(js, url);
    if (assetUrl.origin !== url.origin || !assetUrl.pathname.startsWith('/mask-unmask/assets/')) {
      throw new Error('app script escapes version-specific app asset scope');
    }
    const asset = await request(assetUrl);
    if (/(?:text\/html)/i.test(asset.response.headers.get('content-type') ?? '')) {
      throw new Error('asset returned HTML fallback');
    }
    console.log(JSON.stringify({
      label: item.label, expectedCommit: item.commit, deploymentId: item.deployment,
      inspectedUrl: url.href, htmlSha256: sha256(data), jsPath: assetUrl.pathname,
      jsSha256: sha256(asset.data), bytes: { html: data.length, js: asset.data.length },
      check: 'PASS: candidate direct URL and version-local asset readable',
    }));
  } catch (error) {
    failures++;
    console.error(JSON.stringify({
      label: item.label, deploymentId: item.deployment, check: 'FAIL',
      error: error.message,
    }));
  }
}
if (failures) process.exitCode = 1;
else console.log('NOTE: Read-only asset checks passed. No rollback, no production/domain routing, no access rights or cache recovery tested.');
