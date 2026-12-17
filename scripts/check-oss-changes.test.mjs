import { describe, expect, it } from 'vitest';
import {
  comparisonBase,
  COMMENT_MARKER,
  diffShippedPackages,
  hasPackageChanges,
  renderComment,
  shippedPackages,
  versionFromTitle,
  VERSION_UPDATE_EXEMPT,
} from './check-oss-changes.mjs';

function lock(packages) {
  return { lockfileVersion: 3, packages: { '': { name: 'mask-unmask' }, ...packages } };
}

const base = lock({
  'node_modules/react': { version: '19.3.1', license: 'MIT' },
  'node_modules/react-dom': { version: '19.3.1', license: 'MIT' },
  'node_modules/scheduler': { version: '0.27.0', license: 'MIT' },
  'node_modules/tailwindcss': { version: '4.3.5', dev: true },
  'node_modules/lightningcss': { version: '1.31.0', dev: true },
  'node_modules/vitest': { version: '5.1.1', dev: true },
});

describe('shippedPackages', () => {
  it('includes runtime packages and build-time CSS packages, but not other dev tools', () => {
    const shipped = shippedPackages(base);
    expect([...shipped.keys()].sort()).toEqual(['lightningcss', 'react', 'react-dom', 'scheduler', 'tailwindcss']);
  });
});

describe('diffShippedPackages', () => {
  it('reports no changes when only dev tooling changes', () => {
    const head = lock({ ...base.packages, 'node_modules/vitest': { version: '5.2.0', dev: true } });
    expect(hasPackageChanges(diffShippedPackages(base, head))).toBe(false);
  });

  it('reports version changes, additions and removals of shipped packages', () => {
    const head = lock({
      ...base.packages,
      'node_modules/react': { version: '19.4.0' },
      'node_modules/tailwindcss': { version: '4.4.0', dev: true },
      'node_modules/scheduler': undefined,
      'node_modules/loose-envify': { version: '1.4.0' },
    });
    delete head.packages['node_modules/scheduler'];
    const diff = diffShippedPackages(base, head);
    expect(diff.changed).toEqual([
      { name: 'react', from: '19.3.1', to: '19.4.0' },
      { name: 'tailwindcss', from: '4.3.5', to: '4.4.0' },
    ]);
    expect(diff.added).toEqual([{ name: 'loose-envify', version: '1.4.0' }]);
    expect(diff.removed).toEqual([{ name: 'scheduler', version: '0.27.0' }]);
  });
});

describe('versionFromTitle', () => {
  it('reads the version from a release-please PR title', () => {
    expect(versionFromTitle('chore: release v1.0.2')).toBe('1.0.2');
    expect(versionFromTitle('chore: release 2.0.0')).toBe('2.0.0');
    expect(versionFromTitle('chore: something else')).toBeNull();
  });
});

describe('renderComment', () => {
  it('asks for a new license page when shipped packages change', () => {
    const head = lock({ ...base.packages, 'node_modules/react': { version: '19.4.0' } });
    const body = renderComment({
      diff: diffShippedPackages(base, head),
      licenseFilesChanged: false,
      baseTag: 'v1.0.1',
      nextVersion: '1.0.2',
    });
    expect(body.startsWith(COMMENT_MARKER)).toBe(true);
    expect(body).toContain('追加が必要です');
    expect(body).toContain('https://digi-garden.com/licenses/mask-unmask/v1.0.2/');
    expect(body).toContain('| `react` | 19.3.1 | 19.4.0 |');
  });

  it('flags changes to bundled license files even when packages are unchanged', () => {
    const body = renderComment({
      diff: diffShippedPackages(base, base),
      licenseFilesChanged: true,
      baseTag: 'v1.0.1',
      nextVersion: '1.0.2',
    });
    expect(body).toContain('追加が必要です');
    expect(body).toContain('`licenses/`');
  });

  it('says no page is needed when nothing shipped changed', () => {
    const body = renderComment({
      diff: diffShippedPackages(base, base),
      licenseFilesChanged: false,
      baseTag: 'v1.0.1',
      nextVersion: '1.0.2',
    });
    expect(body).toContain('追加は不要です');
  });
});

describe('VERSION_UPDATE_EXEMPT (@digi-garden/circlenote-tools)', () => {
  const withTools = (version) =>
    lock({ ...base.packages, 'node_modules/@digi-garden/circlenote-tools': { version, license: 'MIT' } });

  it('lists the package as exempt', () => {
    expect(VERSION_UPDATE_EXEMPT).toContain('@digi-garden/circlenote-tools');
  });

  it('does not require a new page when only its version changes', () => {
    const diff = diffShippedPackages(withTools('1.0.1'), withTools('1.0.2'));
    expect(hasPackageChanges(diff)).toBe(false);
    expect(diff.changed).toEqual([]);
    expect(diff.exemptChanged).toEqual([{ name: '@digi-garden/circlenote-tools', from: '1.0.1', to: '1.0.2' }]);
    const body = renderComment({ diff, licenseFilesChanged: false, baseTag: 'vBASE', nextVersion: '9.9.9' });
    expect(body).toContain('追加は不要です');
    expect(body).toContain('- `@digi-garden/circlenote-tools` 1.0.1 → 1.0.2');
  });

  it('still requires a new page when the package is added or removed', () => {
    const added = diffShippedPackages(base, withTools('1.0.1'));
    expect(hasPackageChanges(added)).toBe(true);
    expect(added.added).toEqual([{ name: '@digi-garden/circlenote-tools', version: '1.0.1' }]);
    const removed = diffShippedPackages(withTools('1.0.1'), base);
    expect(hasPackageChanges(removed)).toBe(true);
    expect(removed.removed).toEqual([{ name: '@digi-garden/circlenote-tools', version: '1.0.1' }]);
  });

  it('requires a page for other libraries and mentions the exempt update alongside', () => {
    const head = lock({
      ...base.packages,
      'node_modules/react': { version: '19.4.0' },
      'node_modules/@digi-garden/circlenote-tools': { version: '1.0.2', license: 'MIT' },
    });
    const diff = diffShippedPackages(withTools('1.0.1'), head);
    expect(hasPackageChanges(diff)).toBe(true);
    const body = renderComment({ diff, licenseFilesChanged: false, baseTag: 'vBASE', nextVersion: '9.9.9' });
    expect(body).toContain('追加が必要です');
    expect(body).toContain('| `react` | 19.3.1 | 19.4.0 |');
    expect(body).not.toContain('| `@digi-garden/circlenote-tools`');
    expect(body).toContain('- `@digi-garden/circlenote-tools` 1.0.1 → 1.0.2');
  });
});

describe('release comparison baseline', () => {
  const root = '5b50f2353f7c0f7ac9f6c66a06778561b379a26f';
  function runner(values = {}) {
    const answers = { tag: '', 'rev-parse': 'false', 'rev-list': root,
      show: '{".":"1.0.2"}', ...values };
    return (cmd) => {
      if (!(cmd in answers)) throw new Error('unexpected git command');
      return answers[cmd];
    };
  }
  it('uses the verified initial snapshot before the first tag', () => {
    expect(comparisonBase(runner())).toBe(root);
  });
  it('uses the latest reachable release once tagged', () => {
    expect(comparisonBase(runner({ tag: 'v1.0.3', describe: 'v1.0.3' }))).toBe('v1.0.3');
  });
  it.each([{ 'rev-parse': 'true' }, { 'rev-list': 'other' },
    { show: '{".":"1.0.3"}' }, { tag: 'v9.0.0' }])('rejects unsafe history %j', (state) => {
    expect(() => comparisonBase(runner(state))).toThrow();
  });
});
