/**
 * Publishing: what is on this computer becomes what is on the site. The steps are
 * the ones a developer takes by hand (README, "Deploy"): check the content, keep it
 * as a commit, so every release can be found again and undone, and put it online.
 *
 * Who puts it online is this computer's choice (`wayOf`). Through the repository, the
 * commit is pushed and the repository's own workflow builds and uploads the site
 * (.github/workflows/deploy.yml); publishing then follows that run to its end. Without
 * one, this computer builds and uploads with the hosting script before it commits.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pagesIn } from '../lib/changes.ts';
import type { Store } from './store.ts';

/**
 * What the editor changes, and so what a publish commits. Nothing else ever is.
 * A push of these alone goes without the full checks: `paths-ignore` in `.github/workflows/ci.yml`.
 */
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

/** The repository's workflow that puts a pushed commit online. */
export const WORKFLOW = 'deploy.yml';

export interface Target {
  /** `s3://bucket` or `s3://bucket/prefix`. */
  bucket: string;
  /** The CloudFront distribution's ID. */
  distribution: string;
}

export interface Settings {
  target?: Target;
  /** Publish through the repository: push the commit, and its workflow puts the site online. */
  push?: boolean;
  /** Another way to put `dist/` online, in place of scripts/deploy-aws.sh. */
  deploy?: string[];
}

export interface Change {
  path: string;
  state: 'added' | 'changed' | 'removed';
}

/**
 * Who puts the site online: the repository's workflow, a command of this computer's
 * own, this computer with the hosting script, or nobody.
 */
export type Way = 'repository' | 'command' | 'here' | 'none';

export function wayOf(settings: Settings, remote: boolean, script: boolean): Way {
  if (settings.push && remote) return 'repository';
  if (settings.deploy) return 'command';
  if (settings.target && script) return 'here';
  return 'none';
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
  way: Way;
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
  if (typeof push === 'boolean') settings.push = push;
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
  const settings = await readSettings(root);
  return {
    branch,
    changes: [...changes.values()].sort((a, b) => a.path.localeCompare(b.path)),
    other,
    ...(published ? { published } : {}),
    remote,
    settings,
    way: wayOf(settings, remote, existsSync(path.join(root, 'scripts/deploy-aws.sh'))),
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
  /** Handed to the repository, whose work could not be followed to its end from here. */
  sent?: true;
}

/** How often to ask the repository how far it is, and how long to wait for it (ms). */
export interface Pace {
  every: number;
  /** For its workflow to start after a push. */
  starts: number;
  /** For the workflow to finish. */
  longest: number;
}

const PACE: Pace = { every: 4000, starts: 90_000, longest: 30 * 60_000 };

interface Deploy {
  id: number;
  status: string;
  conclusion: string;
  url: string;
  steps: { name: string; status: string; conclusion: string }[];
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** Reads what `gh run list` or `gh run view` printed as JSON: the run, if there is one. */
export function readRun(output: string): Deploy | undefined {
  let value: unknown;
  try {
    value = JSON.parse(output.slice(output.search(/[[{]/))) as unknown;
  } catch {
    return undefined;
  }
  const run: unknown = Array.isArray(value) ? value[0] : value;
  if (typeof run !== 'object' || run === null) return undefined;
  const { databaseId, status, conclusion, url, jobs } = run as Record<string, unknown>;
  if (typeof databaseId !== 'number') return undefined;
  const steps: Deploy['steps'] = [];
  for (const job of Array.isArray(jobs) ? (jobs as unknown[]) : []) {
    const listed =
      typeof job === 'object' && job !== null ? (job as { steps?: unknown }).steps : [];
    for (const step of Array.isArray(listed) ? (listed as Record<string, unknown>[]) : []) {
      const { name, status: state, conclusion: end } = step;
      steps.push({ name: text(name), status: text(state), conclusion: text(end) });
    }
  }
  return {
    id: databaseId,
    status: text(status),
    conclusion: text(conclusion),
    url: text(url),
    steps,
  };
}

/** Steps of a run that are the runner's own housekeeping, not the site's. */
const HOUSEKEEPING = /^(Set up job|Complete job|Post |Pre )/;

/**
 * Follows the repository's workflow for a commit to its end. `fresh` says the push
 * brought the commit there just now, so that a run for it is about to start; otherwise
 * the run it had is looked up, and started again if it did not put the site online.
 */
export async function follow(
  commit: string,
  branch: string,
  fresh: boolean,
  run: Run,
  log: (line: string) => void,
  pace: Pace,
): Promise<'live' | 'sent' | 'failed'> {
  const wait = () => new Promise((done) => setTimeout(done, pace.every));
  const unseen = (why: string): 'sent' => {
    log(`  ${why}`);
    log('  The repository builds and uploads the site by itself; that takes a few minutes.');
    return 'sent';
  };
  const FIELDS = 'databaseId,status,conclusion,url';
  const find = async () =>
    run('gh', [
      'run',
      'list',
      '--workflow',
      WORKFLOW,
      '--commit',
      commit,
      '--limit',
      '1',
      '--json',
      FIELDS,
    ]);

  let found = await find();
  if (found.code !== 0) {
    return unseen(
      'Its progress cannot be followed from here: the GitHub CLI (gh) does not answer for it.',
    );
  }
  let deploy = readRun(found.output);
  if (!fresh && deploy?.status === 'completed') {
    if (deploy.conclusion === 'success') {
      log('  The site already shows this version.');
      return 'live';
    }
    log('  The repository did not put this version online last time. Asking it again.');
    if ((await run('gh', ['run', 'rerun', String(deploy.id)])).code !== 0) deploy = undefined;
    else {
      const asked = Date.now();
      while (deploy?.status === 'completed' && Date.now() - asked < pace.starts) {
        await wait();
        deploy = readRun((await find()).output);
      }
    }
  }
  if (!fresh && !deploy) {
    const started = await run('gh', ['workflow', 'run', WORKFLOW, '--ref', branch]);
    if (started.code !== 0) {
      return unseen(`The repository has no workflow that puts ${branch} online (${WORKFLOW}).`);
    }
  }
  const since = Date.now();
  while (!deploy && Date.now() - since < pace.starts) {
    await wait();
    found = await find();
    deploy = readRun(found.output);
  }
  if (!deploy) return unseen(`The repository has not started on this version (branch ${branch}).`);

  log(`  ${deploy.url}`);
  const said = new Set<string>();
  let missed = 0;
  while (Date.now() - since < pace.longest) {
    const seen = await run('gh', ['run', 'view', String(deploy.id), '--json', `${FIELDS},jobs`]);
    const now = seen.code === 0 ? readRun(seen.output) : undefined;
    if (!now) {
      if (++missed > 8) return unseen('The repository stopped answering.');
    } else {
      missed = 0;
      deploy = now;
      for (const step of now.steps) {
        const begun = step.status === 'in_progress' || step.status === 'completed';
        if (HOUSEKEEPING.test(step.name) || !begun || said.has(step.name)) continue;
        if (step.status === 'completed' && step.conclusion === 'skipped') continue;
        said.add(step.name);
        log(`  ${step.name}`);
      }
      if (now.status === 'completed') break;
    }
    await wait();
  }
  if (deploy.status !== 'completed') return unseen('The repository is taking longer than usual.');
  if (deploy.conclusion === 'success') return 'live';
  const broke = deploy.steps.find((step) => step.conclusion === 'failure');
  if (deploy.conclusion === 'cancelled')
    log('✗ The repository stopped before the site was online.');
  else
    log(
      `✗ The repository could not put the site online${broke ? `: “${broke.name}” failed` : ''}.`,
    );
  log(`  What went wrong: ${deploy.url}`);
  log('  The version is kept, here and in the repository. Publish again to try once more.');
  return 'failed';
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
  pace: Pace = PACE,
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
  const { settings, way } = before;
  // The repository builds from what is committed: what else lies about here stays here.
  if (way !== 'repository' && before.other.length > 0 && !options.allowOther) {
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

  let live = false;
  if (way === 'command') {
    const [command = '', ...args] = settings.deploy ?? [];
    if (!(await step('Building and uploading the site', command, args))) {
      return failed('The site could not be published. It is as it was.');
    }
    live = true;
  } else if (way === 'here') {
    const { bucket = '', distribution = '' } = settings.target ?? {};
    const args = ['scripts/deploy-aws.sh', bucket, distribution];
    if (!(await step('Building and uploading the site', 'bash', args))) {
      return failed('The site could not be published. It is as it was.');
    }
    live = true;
  } else if (way === 'none') {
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
  const head = (await run('git', ['log', '-1', '--format=%h %s'])).output.trim();
  log(`  ${head}`);

  if (way === 'repository') {
    log('— Sending the version to the repository');
    const pushed = await run('git', ['push', 'origin', 'HEAD'], (line) => log(`  ${line}`));
    if (pushed.code !== 0) {
      return failed(
        'The repository did not take the version. It is kept on this computer; the site is as it was.',
      );
    }
    log('— The repository builds the site and puts it online');
    const commit = (await run('git', ['rev-parse', 'HEAD'])).output.trim();
    const fresh = !pushed.output.includes('Everything up-to-date');
    const ended = await follow(commit, after.branch, fresh, run, log, pace);
    if (ended === 'failed') return { ok: false, live: false };
    await run('git', ['tag', '-f', PUBLISHED]);
    log(ended === 'live' ? '✓ Published.' : '✓ Sent. The site follows in a few minutes.');
    return ended === 'live' ? { ok: true, live: true } : { ok: true, live: false, sent: true };
  }

  if (live) await run('git', ['tag', '-f', PUBLISHED]);
  log(live ? '✓ Published.' : '✓ Version kept. The site itself was not updated.');
  return { ok: true, live };
}
