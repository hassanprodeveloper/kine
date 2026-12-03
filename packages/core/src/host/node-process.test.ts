import { describe, expect, it } from 'vitest';
import { NodeProcessRunner } from './node-process';

const node = process.execPath;

// Windows has no POSIX signals: Node terminates the child forcefully for any signal and reports no signal name
// (https://nodejs.org/api/process.html#signal-events), so a signal assert becomes "the child was terminated" there.
const isWin = process.platform === 'win32';
function expectKilled(r: { signal: string | null; code: number | null }, signal: string): void {
  if (isWin) expect(r.signal !== null || r.code !== 0).toBe(true);
  else expect(r.signal).toBe(signal);
}

describe('NodeProcessRunner', () => {
  it('passes args as an array with no shell', async () => {
    const r = await new NodeProcessRunner().spawn(
      node,
      ['-e', 'process.stdout.write(JSON.stringify(process.argv.slice(1)))', 'a b', '$HOME', ';echo x', '"q"'],
      {},
    );
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual(['a b', '$HOME', ';echo x', '"q"']);
    expect(typeof r.pid).toBe('number');
  });

  it('captures stdout, stderr and the exit code, streaming chunks', async () => {
    const out: string[] = [];
    const r = await new NodeProcessRunner().spawn(
      node,
      ['-e', 'process.stdout.write("o");process.stderr.write("e");process.exit(3)'],
      { onStdout: (c) => out.push(c) },
    );
    expect(r).toMatchObject({ code: 3, signal: null, stdout: 'o', stderr: 'e' });
    expect(out.join('')).toBe('o');
  });

  it('writes stdin then closes it', async () => {
    const r = await new NodeProcessRunner().spawn(
      node,
      ['-e', 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write(s.toUpperCase()))'],
      { stdin: 'hello' },
    );
    expect(r.stdout).toBe('HELLO');
  });

  it('uses opts.env as the whole child env and opts.cwd', async () => {
    const r = await new NodeProcessRunner().spawn(
      node,
      ['-e', 'process.stdout.write(JSON.stringify([process.env.FOO??null,process.env.PATH??null,process.cwd()]))'],
      { env: { FOO: 'bar' }, cwd: process.cwd() },
    );
    expect(JSON.parse(r.stdout)).toEqual(['bar', null, process.cwd()]);
  });

  it('inherits the process env when opts.env is unset', async () => {
    process.env.KINE_NP_TEST = 'yes';
    const r = await new NodeProcessRunner().spawn(node, ['-e', 'process.stdout.write(process.env.KINE_NP_TEST??"")'], {});
    expect(r.stdout).toBe('yes');
  });

  it('timeout sends SIGTERM and resolves with the signal', async () => {
    const t0 = Date.now();
    const r = await new NodeProcessRunner().spawn(node, ['-e', 'setInterval(()=>{},1000)'], { timeoutMs: 200 });
    expectKilled(r, 'SIGTERM');
    if (!isWin) expect(r.code).toBeNull();
    expect(Date.now() - t0).toBeLessThan(4000);
  });

  it('escalates to SIGKILL after the grace period when SIGTERM is ignored', async () => {
    // Abort only once the child printed "ready" (its SIGTERM handler is installed); a fixed timeout raced startup.
    const ac = new AbortController();
    const r = await new NodeProcessRunner({ killGraceMs: 200 }).spawn(
      node,
      ['-e', 'process.on("SIGTERM",()=>{});process.stdout.write("ready");setInterval(()=>{},1000)'],
      {
        signal: ac.signal,
        timeoutMs: 20_000,
        onStdout: (c) => {
          if (c.includes('ready')) ac.abort();
        },
      },
    );
    expectKilled(r, 'SIGKILL');
  });

  it('an abort signal kills the child', async () => {
    const ac = new AbortController();
    const p = new NodeProcessRunner().spawn(node, ['-e', 'setInterval(()=>{},1000)'], { signal: ac.signal });
    setTimeout(() => ac.abort(), 150);
    expectKilled(await p, 'SIGTERM');
  });

  it('accepts windowsVerbatimArguments (ignored off win32)', async () => {
    const r = await new NodeProcessRunner().spawn(node, ['-e', 'process.stdout.write("ok")'], {
      windowsVerbatimArguments: true,
    });
    expect(r.stdout).toBe('ok');
  });

  it('rejects when the binary does not exist', async () => {
    await expect(new NodeProcessRunner().spawn('/no/such/binary-kine', [], {})).rejects.toThrow();
  });

  it('calls onSpawn once with the child pid, and ignores a throwing hook', async () => {
    const pids: number[] = [];
    const r = await new NodeProcessRunner().spawn(process.execPath, ['-e', '0'], { onSpawn: (pid) => void pids.push(pid) });
    expect(pids).toEqual([r.pid]);
    const r2 = await new NodeProcessRunner().spawn(process.execPath, ['-e', '0'], {
      onSpawn: () => {
        throw new Error('denied');
      },
    });
    expect(r2.code).toBe(0);
  });
});
