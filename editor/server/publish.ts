/**
 * Publishing: what is on this computer becomes what is on the site. The steps are
 * the ones a developer takes by hand (README, "Deploy"): check the content, build and
 * upload with the hosting script, then keep the published state as a commit, so every
 * release can be found again and undone.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pagesIn } from '../lib/changes.ts';
import type { Store } from './store.ts';

/** What the editor changes, and so what a publish commits. Nothing else ever is. */
export const CONTENT = [
  'src/content',
  'src/data',
  'public/media',
  'media-sources',
  'MEDIA.md',
  'FILMS-TO-REQUEST.md',
] as const;

/** The tag on the commit that is live. */
export const PUBLISHED = 'published';

export interface Target {
  /** `s3://bucket` or `s3://bucket/prefix`. */
  bucket: string;
  /** The CloudFront distribution's ID. */
  distribution: string;
}

export interface Settings {
  target?: Target;
  /** Send each published commit to the repository's remote as well. */
  push?: boolean;
  /** Another way to put `dist/` online, in place of scripts/deploy-aws.sh. */
  deploy?: string[];
}

export interface Change {
  path: string;
  state: 'added' | 'changed' | 'removed';
}

export interface Status {
  branch: string;
  /** Content that differs from what was last published. */
  changes: Change[];
  /** Files outside the content with changes that are not committed. */
  other: string[];
  /** When the site was last published from here (ISO date), if it has been. */
  published?: string;
  remote: boolean;
  settings: Settings;
}

export interface Ran {
  code: number;
  output: string;
}

/** Runs a command in the project, and hands on each line it prints. */
export type Run = (
  command: string,
  args: readonly string[],
  onLine?: (line: string) => void,
) => Promise<Ran>;

export function runner(root: string): Run {
  return (command, args, onLine) =>
    new Promise((resolve) => {
      const child = spawn(command, [...args], {
        cwd: root,
        env: { ...process.env, LEFTHOOK: '0', FORCE_COLOR: '0', NO_COLOR: '1' },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let output = '';
      let pending = '';
      const take = (chunk: Buffer) => {
        const text = chunk.toString('utf8');
        output += text;
        pending += text;
        const lines = pending.split(/\r?\n|\r/);
        pending = lines.pop() ?? '';
        if (onLine) for (const line of lines) if (line.trim()) onLine(line);
      };
      child.stdout.on('data', take);
      child.stderr.on('data', take);
      child.on('error', (error) => resolve({ code: 127, output: error.message }));
      child.on('close', (code) => {
        if (onLine && pending.trim()) onLine(pending);
        resolve({ code: code ?? 1, output });
      });
    });
}

const settingsFile = (root: string) => path.join(root, '.editor/publish.json');

export async function readSettings(root: string): Promise<Settings> {
  const file = settingsFile(root);
  if (!existsSync(file)) return {};
  try {
    return checkSettings(JSON.parse(await readFile(file, 'utf8')) as unknown);
  } catch {
    return {};
  }
}

/** Settings as they may be kept: nothing a shell could read as more than one word. */
export function checkSettings(value: unknown): Settings {
  const settings: Settings = {};
  if (typeof value !== 'object' || value === null) return settings;
  const { target, push, deploy } = value as Record<string, unknown>;
  if (typeof target === 'object' && target !== null) {
    const { bucket, distribution } = target as Record<string, unknown>;
    if (
      typeof bucket === 'string' &&
      typeof distribution === 'string' &&
      /^s3:\/\/[a-z0-9][a-z0-9.-]{1,61}[a-z0-9](\/[A-Za-z0-9._/-]*)?$/.test(bucket) &&
      /^[A-Z0-9]{8,20}$/.test(distribution)
    ) {
      settings.target = { bucket, distribution };
    }
  }
  if (push === true) settings.push = true;
  if (
    Array.isArray(deploy) &&
    deploy.length > 0 &&
    deploy.every((part) => typeof part === 'string')
  ) {
    settings.deploy = deploy;
  }
  return settings;
}

export async function writeSettings(root: string, value: unknown): Promise<Settings> {
  const settings = { ...(await readSettings(root)), ...checkSettings(value) };
  const file = settingsFile(root);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(settings, null, 2) + '\n');
  return settings;
}

const isContent = (file: string) =>
  CONTENT.some((entry) => file === entry || file.startsWith(entry + '/'));

/** Reads `git status --porcelain -z`: a state and a path each, renames with their old path after. */
export function readPorcelain(text: string): Change[] {
  const changes: Change[] = [];
  const fields = text.split('\0');
  for (let index = 0; index < fields.length; index++) {
    const field = fields[index] ?? '';
    if (field.length < 4) continue;
    const code = field.slice(0, 2);
    const file = field.slice(3);
    if (code.includes('R') || code.includes('C')) index++;
    const state =
      code === '??' || code.includes('A') ? 'added' : code.includes('D') ? 'removed' : 'changed';
    changes.push({ path: file, state });
  }
  return changes;
}

/** Reads `git diff --name-status -z`: a letter, then a path (two after a rename). */
export function readNameStatus(text: string): Change[] {
  const changes: Change[] = [];
  const fields = text.split('\0').filter((field) => field !== '');
  for (let index = 0; index < fields.length; index++) {
    const code = fields[index] ?? '';
    const renamed = code.startsWith('R') || code.startsWith('C');
    if (renamed) index++;
    const file = fields[++index];
    if (file === undefined) break;
    changes.push({
      path: file,
      state:
        code.startsWith('A') || renamed ? 'added' : code.startsWith('D') ? 'removed' : 'changed',
    });
  }
  return changes;
}

export async function status(root: string, run: Run = runner(root)): Promise<Status> {
  const git = async (...args: string[]) => run('git', args);
  const branch = (await git('rev-parse', '--abbrev-ref', 'HEAD')).output.trim();
  const working = readPorcelain(
    (await git('status', '--porcelain=v1', '-z', '--untracked-files=all')).output,
  );
  const changes = new Map<string, Change>();
  const tagged = (await git('rev-parse', '-q', '--verify', `refs/tags/${PUBLISHED}`)).code === 0;
  let published: string | undefined;
  if (tagged) {
    published = (await git('log', '-1', '--format=%cI', PUBLISHED)).output.trim() || undefined;
    const since = await git('diff', '--name-status', '-z', PUBLISHED, 'HEAD', '--', ...CONTENT);
    for (const change of readNameStatus(since.output)) changes.set(change.path, change);
  }
  const other: string[] = [];
  for (const change of working) {
    if (isContent(change.path)) changes.set(change.path, change);
    else other.push(change.path);
  }
  const remote = (await git('remote')).output.trim() !== '';
  return {
    branch,
    changes: [...changes.values()].sort((a, b) => a.path.localeCompare(b.path)),
    other,
    ...(published ? { published } : {}),
    remote,
    settings: await readSettings(root),
  };
}

export function message(changes: readonly Change[]): string {
  const pages = pagesIn(changes);
  const named =
    pages.slice(0, 4).join(', ') + (pages.length > 4 ? ` and ${pages.length - 4} more` : '');
  return `content: publish ${named || 'the site'}`;
}

export interface Outcome {
  ok: boolean;
  /** Whether the site itself was updated, or only a version kept. */
  live: boolean;
}

/**
 * Publishes the site as it is on this computer. Each step says what it does through
 * `log`; the first that fails ends it, and nothing after it happens.
 */
export async function publish(
  root: string,
  store: Store,
  options: { allowOther?: boolean },
  log: (line: string) => void,
  run: Run = runner(root),
): Promise<Outcome> {
  const failed = (line: string): Outcome => {
    log(`✗ ${line}`);
    return { ok: false, live: false };
  };
  const step = async (title: string, command: string, args: readonly string[]) => {
    log(`— ${title}`);
    const ran = await run(command, args, (line) => log(`  ${line}`));
    return ran.code === 0;
  };

  log('— Checking the content');
  const problems = await store.problems();
  if (problems.length > 0) {
    for (const problem of problems) log(`  ${problem}`);
    return failed('The content has problems. Nothing was published.');
  }
  const before = await status(root, run);
  if (before.other.length > 0 && !options.allowOther) {
    for (const file of before.other.slice(0, 12)) log(`  ${file}`);
    return failed('Files outside the content have changes that are not committed.');
  }

  log('— Tidying media that no page shows any more');
  for (const gone of await store.sweep(true)) log(`  to the trash: ${gone}`);

  if ((await run('ffprobe', ['-version'])).code === 0) {
    if (!(await step('Updating the media catalogue', 'pnpm', ['--silent', 'media:catalog']))) {
      log('  The catalogue could not be updated. Publishing goes on; run `pnpm media:check`.');
    }
  }

  const { settings } = before;
  const script = existsSync(path.join(root, 'scripts/deploy-aws.sh'));
  let live = false;
  if (settings.deploy) {
    const [command = '', ...args] = settings.deploy;
    if (!(await step('Building and uploading the site', command, args))) {
      return failed('The site could not be published. It is as it was.');
    }
    live = true;
  } else if (settings.target && script) {
    const { bucket, distribution } = settings.target;
    const args = ['scripts/deploy-aws.sh', bucket, distribution];
    if (!(await step('Building and uploading the site', 'bash', args))) {
      return failed('The site could not be published. It is as it was.');
    }
    live = true;
  } else {
    if (!(await step('Building the site', 'pnpm', ['--silent', 'build']))) {
      return failed('The site does not build. Nothing was published.');
    }
    log('  No hosting is set up here, so the site itself is not updated.');
  }

  log('— Keeping this version');
  const paths = CONTENT.filter((entry) => existsSync(path.join(root, entry)));
  const after = await status(root, run);
  const uncommitted = readPorcelain(
    (await run('git', ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--', ...paths]))
      .output,
  );
  if (uncommitted.length > 0) {
    if ((await run('git', ['add', '-A', '--', ...paths])).code !== 0) {
      return { ...failed('The changes could not be added to the repository.'), live };
    }
    const committed = await run(
      'git',
      ['commit', '--quiet', '-m', message(after.changes), '--', ...paths],
      (line) => log(`  ${line}`),
    );
    if (committed.code !== 0) {
      return { ...failed('The version could not be committed.'), live };
    }
  } else log('  Nothing new to commit.');
  if (live) await run('git', ['tag', '-f', PUBLISHED]);
  const head = (await run('git', ['log', '-1', '--format=%h %s'])).output.trim();
  log(`  ${head}`);

  if (settings.push && after.remote) {
    if (
      !(await step('Sending the version to the remote repository', 'git', [
        'push',
        'origin',
        'HEAD',
      ]))
    ) {
      log('  The push failed. The site is published; push again later.');
    }
  }
  log(live ? '✓ Published.' : '✓ Version kept. The site itself was not updated.');
  return { ok: true, live };
}
