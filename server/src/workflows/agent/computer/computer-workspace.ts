// AgentRun's attached Workspace (serve src/workspace/attach.ts, 0.1.0-beta.38: attachedWorkspace, Processes,
// COMPUTER_CHUNK), as Artifacts runs it: a run's folder inside a computer, its file calls and exec going to the
// computer's computerd client (@parcha/agentrun-computer's ComputerClient) at <root>/<path>, and `process` the computer's
// own. Changed for Artifacts, whose run folder lives in the computer itself rather than mounted into it from a disk:
// - the folder is `root` in the computer (serve's is always /workspace, its mount point), so a computer of any vendor
//   (a container, a VM) takes its folder where it has one;
// - with no mounted base, there is no host-side sync after a write (serve's `synced`, a bind mount's) and no grep through
//   the base (refused: pi's tools search with bash); serve's mount read-back (checkReadBack) has no place;
// - the computer is the run's alone and its Agents use any file of it: `root` may be "/" (pi's environment's workspace),
//   and a symbolic link is followed as any program there follows it (serve refuses one, to keep a call in its folder);
//   remove takes a link itself away, not what it points at.
// Every other line is serve's.
import { randomBytes } from "node:crypto";
import type {
  ComputerClient, DaemonMethod, DaemonMethods, Empty, FileStat, ProcessExit, ProcessListParams, ProcessListResult, ProcessReadParams,
  ProcessReadResult, ProcessSignalParams, ProcessSignalResult, ProcessStartParams, ProcessStartResult, ProcessWaitParams, ProcessWriteParams,
  Result,
} from "@parcha/agentrun-computer";
import { relativeSegments } from "./paths.js";
import {
  abortError, type Entry, EXEC_OUTPUT_MAX, type ExecOptions, type ExecResult, type GrepResult, READ_MAX, type Stat, type Workspace,
  WorkspaceError, type WorkspaceErrorCode,
} from "./workspace.js";

/** A computer's background processes, computerd's process calls: what the background tools call, through the
 *  Workspace. start's `cwd` and `log` are taken relative to the run's folder. */
export interface Processes {
  start(params: ProcessStartParams): Promise<Result<ProcessStartResult>>;
  read(params: ProcessReadParams): Promise<Result<ProcessReadResult>>;
  write(params: ProcessWriteParams): Promise<Result<Empty>>;
  signal(params: ProcessSignalParams): Promise<Result<ProcessSignalResult>>;
  wait(params: ProcessWaitParams): Promise<Result<ProcessExit>>;
  list(params: ProcessListParams): Promise<Result<ProcessListResult>>;
}

/** The most bytes one computerd read or write call moves (its MAX_CHUNK_BYTES). */
export const COMPUTER_CHUNK = 512 * 1024;
/** How many times a read of more than one chunk starts again when the file changed under it. */
const READ_ATTEMPTS = 3;
/** How long one process.read of exec's output waits for bytes or the end (computerd's MAX_READ_WAIT_MS is the most). */
const EXEC_READ_WAIT_MS = 10_000;
/** How long exec waits for the process's exit once both its streams have ended. */
const EXEC_EXIT_WAIT_MS = 10_000;

const CODES: Record<string, WorkspaceErrorCode> = {
  not_found: "NOT_FOUND", exists: "EXISTS", limit: "TOO_LARGE", timeout: "TIMEOUT",
  invalid: "REFUSED", denied: "REFUSED", unsupported: "REFUSED", is_dir: "REFUSED", not_dir: "REFUSED",
};

/** A computer call's value, or its error as a WorkspaceError (one computerd did not name is UNAVAILABLE). */
async function value<T>(call: Promise<Result<T>>, path: string): Promise<T> {
  const result = await call;
  if (result.ok) return result.value;
  throw new WorkspaceError(CODES[result.error.code] ?? "UNAVAILABLE", `${JSON.stringify(path === "" ? "." : path)}: ${result.error.message}`, { path });
}

const bytesOf = (data: Uint8Array | string): Uint8Array => (typeof data === "string" ? Buffer.from(data, "utf8") : data);
const base64 = (bytes: Uint8Array): string => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
const chunks = (bytes: Uint8Array): Uint8Array[] => {
  const out: Uint8Array[] = [];
  for (let at = 0; at < bytes.length; at += COMPUTER_CHUNK) out.push(bytes.subarray(at, at + COMPUTER_CHUNK));
  return out.length === 0 ? [bytes] : out;
};

/**
 * The run's folder `root` (an absolute path in the computer) reached through `client`, the computer's computerd client.
 * File calls and exec go to it at <root>/<path>; `process` is the computer's.
 */
export function computerWorkspace(client: ComputerClient, root: string): Workspace {
  const MOUNT_AT = root.replace(/\/+$/, "") || "/";
  /** The computer's absolute path of `rel`, a path relative to the root. */
  const pathOf = (rel: string): string => (rel === "" ? MOUNT_AT : MOUNT_AT === "/" ? `/${rel}` : `${MOUNT_AT}/${rel}`);
  const call = <M extends DaemonMethod>(method: M, params: DaemonMethods[M]["params"]): Promise<Result<DaemonMethods[M]["result"]>> => client.call(method, params);
  const at = (path: string): { rel: string; abs: string; segments: string[] } => {
    const segments = relativeSegments(path);
    const rel = segments.join("/");
    return { rel, abs: pathOf(rel), segments };
  };
  const below = (path: string, what: string): { rel: string; abs: string; segments: string[] } => {
    const where = at(path);
    if (where.segments.length === 0) throw new WorkspaceError("REFUSED", `the workspace's root is a directory, not ${what}`, { path: "" });
    return where;
  };
  /** What is at `abs`, a link there followed (`follow`, the default) or not; undefined when nothing is. */
  const statOf = async (abs: string, rel: string, follow = true): Promise<FileStat | undefined> => {
    const result = await call("files.stat", { path: abs, follow });
    if (result.ok) return result.value;
    if (result.error.code === "not_found") return undefined;
    return value(Promise.resolve(result), rel);
  };

  const processes: Processes = {
    start: async (params) => {
      const log = params.log === undefined ? {} : { log: below(params.log, "a log file").abs };
      return call("process.start", { ...params, cwd: at(params.cwd ?? "").abs, ...log });
    },
    read: (params) => call("process.read", params),
    write: (params) => call("process.write", params),
    signal: (params) => call("process.signal", params),
    wait: (params) => call("process.wait", params),
    list: (params) => call("process.list", params),
  };

  return {
    process: processes,

    async read(path, range) {
      const { rel, abs } = below(path, "a file");
      const offset = range?.offset ?? 0;
      const length = range?.length;
      if (!Number.isSafeInteger(offset) || offset < 0 || (length !== undefined && (!Number.isSafeInteger(length) || length < 0))) {
        throw new WorkspaceError("REFUSED", "a read's offset and length are whole numbers, 0 or more", { path: rel });
      }
      if (length !== undefined && length > READ_MAX) throw new WorkspaceError("TOO_LARGE", `a read returns at most ${READ_MAX} bytes`, { path: rel });
      // One computerd read is one version of the file. A read of more chunks than one checks the file's size and time
      // before and after, and starts again when a write replaced it in between, so it never joins two versions.
      for (let attempt = 1; ; attempt++) {
        const before = await statOf(abs, rel);
        // What is there is checked before any chunk, so a read of no bytes still says a missing path or a folder.
        if (before === undefined) throw new WorkspaceError("NOT_FOUND", `${JSON.stringify(rel)} is not there`, { path: rel });
        if (before.type !== "file") throw new WorkspaceError("REFUSED", `${JSON.stringify(rel)} is ${before.type === "dir" ? "a directory" : "not a file"}`, { path: rel });
        const parts: Uint8Array[] = [];
        let got = 0;
        let calls = 0;
        for (let next = offset; ;) {
          const want = length === undefined ? COMPUTER_CHUNK : Math.min(COMPUTER_CHUNK, length - got);
          if (want === 0) break;
          const chunk = await value(call("files.read", { path: abs, offset: next, length: want }), rel);
          calls++;
          if (length === undefined && chunk.size - offset > READ_MAX) throw new WorkspaceError("TOO_LARGE", `${JSON.stringify(rel)} is ${chunk.size} bytes; a read returns at most ${READ_MAX} (read it in ranges)`, { path: rel });
          const data = Buffer.from(chunk.data, "base64");
          parts.push(data);
          got += data.length;
          next += data.length;
          if (chunk.eof || data.length === 0) break;
        }
        if (calls <= 1) return Buffer.concat(parts);
        const after = await statOf(abs, rel);
        if (after !== undefined && before !== undefined && after.size === before.size && after.mtimeMs === before.mtimeMs) return Buffer.concat(parts);
        if (attempt === READ_ATTEMPTS) throw new WorkspaceError("UNAVAILABLE", `${JSON.stringify(rel)} kept changing while it was read (${READ_ATTEMPTS} tries)`, { path: rel });
      }
    },

    async write(path, data) {
      const { rel, abs, segments } = below(path, "a file");
      const bytes = bytesOf(data);
      const existing = await statOf(abs, rel);
      if (existing !== undefined && existing.type !== "file") throw new WorkspaceError("REFUSED", `${JSON.stringify(rel)} is not a file`, { path: rel });
      // computerd replaces a file in place: the bytes go to a temporary file beside it, which a move puts in its place.
      const tempRel = [...segments.slice(0, -1), `.workspace-${randomBytes(8).toString("hex")}.tmp`].join("/");
      const temp = pathOf(tempRel);
      const mode = existing === undefined ? undefined : existing.mode & 0o777;
      try {
        let written = 0;
        for (const [i, part] of chunks(bytes).entries()) {
          await value(i === 0
            ? call("files.write", { path: temp, data: base64(part), parents: true, ...(mode === undefined ? {} : { mode: 0o600 }) })
            : call("files.write", { path: temp, data: base64(part), append: true }), rel);
          written += part.length;
        }
        if (mode !== undefined && mode !== 0o600) await value(call("files.write", { path: temp, data: "", offset: written, mode }), rel);
        await value(call("files.move", { from: temp, to: abs, overwrite: true }), rel);
      } catch (error) {
        await call("files.remove", { path: temp }).catch(() => undefined);
        throw error;
      }
    },

    async append(path, data) {
      const { rel, abs } = below(path, "a file");
      for (const part of chunks(bytesOf(data))) await value(call("files.write", { path: abs, data: base64(part), append: true, parents: true }), rel);
    },

    async stat(path): Promise<Stat | undefined> {
      const { rel, abs } = at(path);
      const result = await call("files.stat", { path: abs, follow: true });
      if (!result.ok) {
        // Nothing there, or a file in the place of a folder on the way: nothing is at the path.
        if (result.error.code === "not_found" || result.error.code === "not_dir") return undefined;
        return value(Promise.resolve(result), rel);
      }
      const { type, size, mtimeMs } = result.value;
      return { kind: type === "symlink" ? "link" : type === "dir" ? "dir" : type === "file" ? "file" : "other", size: type === "dir" ? 0 : size, mtimeMs };
    },

    async list(dir) {
      const { rel, abs } = at(dir);
      const entries: Entry[] = [];
      for (let offset = 0; ;) {
        const page = await value(call("files.list", { path: abs, depth: 1, offset }), rel);
        for (const entry of page.entries) {
          const name = entry.path.slice(entry.path.lastIndexOf("/") + 1);
          if (entry.type === "file") entries.push({ name, kind: "file", size: entry.size, mtimeMs: entry.mtimeMs });
          else if (entry.type === "dir") entries.push({ name, kind: "dir", size: 0, mtimeMs: entry.mtimeMs });
        }
        if (!page.truncated || page.entries.length === 0) break;
        offset += page.entries.length;
      }
      return entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    },

    async mkdir(dir) {
      const { rel, abs, segments } = at(dir);
      if (segments.length === 0) return;
      await value(call("files.mkdir", { path: abs, parents: true }), rel);
    },

    async grep(): Promise<GrepResult> {
      throw new WorkspaceError("REFUSED", "grep is not a computer call: search with bash (grep, rg) in the computer");
    },

    async remove(path, options = {}) {
      const where = at(path);
      if (where.segments.length === 0) throw new WorkspaceError("REFUSED", "the workspace's root is never removed", { path: "" });
      // A link is taken away itself, not what it points at.
      const existing = await statOf(where.abs, where.rel, false);
      if (existing === undefined) {
        if (options.force) return;
        throw new WorkspaceError("NOT_FOUND", `${JSON.stringify(where.rel)} is not there`, { path: where.rel });
      }
      await value(call("files.remove", { path: where.abs, ...(options.recursive ? { recursive: true } : {}) }), where.rel);
    },

    // exec is a computerd process, not exec.run: exec.run keeps the head of each stream (360 KB at most) and answers
    // once, at its end, where a caller (bash) needs the output as it comes and the end of a long one. The process is
    // read as it comes (process.read, each stream from its own offset), every byte given to onOutput and the first
    // maxOutput of each kept; at the deadline or an abort it is sent KILL (computerd's guard then ends everything it
    // started), and once it ends its guard kills whatever it left, so nothing it started outlives it.
    async exec(argv: readonly string[], options: ExecOptions): Promise<ExecResult> {
      if (options.stdin !== undefined) throw new WorkspaceError("REFUSED", "exec with stdin runs on the run's folder, not in a computer: a computer's exec takes no stdin");
      if (options.network !== undefined) throw new WorkspaceError("REFUSED", "a command in a computer has the computer's own network: its exec takes no network of its own, and nothing ran");
      const { timeoutMs, signal } = options;
      if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new WorkspaceError("REFUSED", "exec's timeoutMs is a number above 0");
      const cap = options.maxOutput ?? EXEC_OUTPUT_MAX;
      if (!Number.isSafeInteger(cap) || cap < 0) throw new WorkspaceError("REFUSED", "exec's maxOutput is a whole number, 0 or more");
      if (signal?.aborted) throw abortError(signal);
      const { abs, rel } = at(options.cwd ?? "");
      const { id } = await value(call("process.start", { argv: [...argv], cwd: abs, env: { ...options.env } }), rel);
      let timedOut = false;
      let aborted = false;
      let truncated = false;
      const kill = (): void => void call("process.signal", { id, signal: "KILL" }).catch(() => undefined);
      const timer = setTimeout(() => { timedOut = true; kill(); }, timeoutMs);
      const onAbort = (): void => { aborted = true; kill(); };
      signal?.addEventListener("abort", onAbort, { once: true });
      const kept = { stdout: [] as Buffer[], stderr: [] as Buffer[] };
      const readAll = async (stream: "stdout" | "stderr"): Promise<void> => {
        let have = 0;
        for (let offset = 0; ;) {
          const page = await value(call("process.read", { id, stream, offset, waitMs: EXEC_READ_WAIT_MS }), rel);
          const data = Buffer.from(page.data, "base64");
          if (page.dropped > 0) truncated = true;
          if (data.length > 0) {
            if (options.onOutput) {
              try { options.onOutput({ stream, data }); } catch { /* the caller's callback; its error is not the call's */ }
            }
            const room = cap - have;
            if (data.length > room) truncated = true;
            if (room > 0) {
              const part = data.length > room ? data.subarray(0, room) : data;
              kept[stream].push(part);
              have += part.length;
            }
          }
          offset = page.nextOffset;
          if (page.exited) return;
        }
      };
      let exit: ProcessExit;
      try {
        await Promise.all([readAll("stdout"), readAll("stderr")]);
        exit = await value(call("process.wait", { id, timeoutMs: EXEC_EXIT_WAIT_MS }), rel);
      } catch (error) {
        kill();
        throw error;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
      }
      if (aborted) throw abortError(signal);
      return {
        stdout: Buffer.concat(kept.stdout), stderr: Buffer.concat(kept.stderr).toString("utf8"),
        // computerd names a signal without SIG ("TERM"); the port says it as Node does ("SIGTERM").
        code: timedOut ? null : exit.exitCode, signal: exit.signal === null ? (timedOut ? "SIGKILL" : null) : `SIG${exit.signal.replace(/^SIG/, "")}`, timedOut, truncated,
      };
    },
  };
}
