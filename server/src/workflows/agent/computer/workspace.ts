// AgentRun's Workspace port (serve src/workspace/workspace.ts, 0.1.0-beta.38), as Artifacts runs it: its error, its
// entries, its exec and the Workspace interface, unchanged, but for the two members of serve's mount flow (mountSpec,
// attach): Artifacts' run folder lives in the computer itself, so nothing is mounted into it. Changed too: Artifacts'
// computer is the run's alone, so its workspace follows symbolic links (computer-workspace.ts).
//
// The Workspace: the one way the tools touch the computer's files. One Workspace is scoped to ONE root folder (the run's
// folder, or "/" for pi's environment: the whole computer) and takes paths relative to it only (paths.ts).
//
// Rules every backend keeps:
// - A path is relative and normalized: an absolute path, "..", ".", an empty segment, a NUL or a backslash is ESCAPE.
// - The port does not serialize. Two calls on one path race as two processes would; callers own their ordering.
import type { Processes } from "./computer-workspace.js";

/** Why a workspace call failed. */
export type WorkspaceErrorCode =
  /** The path, or the program exec was asked to run, is not there. */
  | "NOT_FOUND"
  /** The path is not a relative path below the root: absolute, "..", or a bad segment. Nothing was touched. */
  | "ESCAPE"
  /** More than the call allows (a read past READ_MAX). */
  | "TOO_LARGE"
  /** The call ran past its deadline. exec reports its own deadline as `timedOut`, not as this. */
  | "TIMEOUT"
  /** The backend cannot answer: the root is gone, the disk is full or read-only, an I/O error. */
  | "UNAVAILABLE"
  /** The call is not allowed on what is there: a directory read as a file, a non-empty directory removed without
   *  `recursive`, a bad regex, or a method this backend does not have yet. */
  | "REFUSED"
  /** Something is in the way: a file where a directory has to be made. */
  | "EXISTS";

export class WorkspaceError extends Error {
  readonly code: WorkspaceErrorCode;
  /** The relative path the call was about, when there is one. */
  readonly path: string | undefined;
  constructor(code: WorkspaceErrorCode, message: string, options?: { path?: string; cause?: unknown }) {
    super(message, options?.cause === undefined ? undefined : { cause: options.cause });
    this.name = "WorkspaceError";
    this.code = code;
    this.path = options?.path;
  }
}

/** What an exec whose signal aborted rejects with: the signal's reason, or an AbortError. */
export const abortError = (signal: AbortSignal | undefined): unknown =>
  signal?.reason ?? new DOMException("This operation was aborted", "AbortError");

export const isWorkspaceError = (error: unknown, code?: WorkspaceErrorCode): error is WorkspaceError =>
  error instanceof WorkspaceError && (code === undefined || error.code === code);

/** One entry of a directory. Only files and directories are listed: a pipe or a socket is left out. `mtimeMs`: when it
 *  last changed, in milliseconds since the epoch, as Stat's. `unreadable`: a file this backend sees but cannot read. */
export type Entry = {
  readonly name: string;
  readonly kind: "file" | "dir";
  readonly size: number;
  readonly mtimeMs: number;
  readonly unreadable?: true;
};

/** What is at a path, a symbolic link followed to what it points at; a pipe, a socket or a device is "other". A
 *  folder's size is 0, as list says. */
export type Stat = { readonly kind: "file" | "dir" | "link" | "other"; readonly size: number; readonly mtimeMs: number };

/** One line grep found. `line` counts from 1; `text` is the line, cut at GREP_LINE_MAX characters. */
export type GrepMatch = { readonly path: string; readonly line: number; readonly text: string };

/** What grep found, and whether it stopped early: at `max` matches, or at its time cap. */
export type GrepResult = { readonly matches: readonly GrepMatch[]; readonly truncated: false | "max" | "time" };

export type GrepOptions = {
  /** The file or directory searched, relative to the root (default: the whole root). */
  readonly path?: string;
  /** Only files whose path matches: `*`, `**` and `?`. */
  readonly glob?: string;
  /** The most matches returned (default and ceiling GREP_MAX). */
  readonly max?: number;
  /** How long it searches before it stops and returns what it has, truncated "time". */
  readonly timeMs?: number;
};

export type ExecOptions = {
  /** The directory it runs in, relative to the root (default: the root). Checked as every path is. */
  readonly cwd?: string;
  /** The whole environment: nothing is inherited, so no HOME and no PATH unless they are here. */
  readonly env: Readonly<Record<string, string>>;
  /** Bytes for its stdin (default: none, stdin at end of file). */
  readonly stdin?: Uint8Array;
  /** The deadline. At it, the whole process group is killed and `timedOut` is true. */
  readonly timeoutMs: number;
  /** The most bytes kept of stdout, and of stderr, each (default EXEC_OUTPUT_MAX). Past it the rest is read and
   *  dropped, and `truncated` is true. */
  readonly maxOutput?: number;
  /** Each piece of output as it comes, ALL of it, past maxOutput too. An error it throws is ignored. */
  readonly onOutput?: (chunk: { readonly stream: "stdout" | "stderr"; readonly data: Uint8Array }) => void;
  /** Ends the call: the whole process group is killed, and exec rejects with the signal's reason (an AbortError). A
   *  signal already aborted runs nothing. */
  readonly signal?: AbortSignal;
  /** "deny": the program reaches no network. A backend that cannot deny a program's network refuses the call. */
  readonly network?: "deny";
};

export type ExecResult = {
  readonly stdout: Uint8Array;
  readonly stderr: string;
  /** Its exit code, or null when a signal ended it (the deadline's kill included). */
  readonly code: number | null;
  /** The signal that ended it, in Node's naming ("SIGTERM", "SIGSEGV"), or null when it exited on its own. */
  readonly signal: string | null;
  readonly timedOut: boolean;
  /** stdout or stderr went past `maxOutput`, and was cut. */
  readonly truncated: boolean;
};

/** The most bytes one read returns (a read asking for more, or of a bigger file with no `length`, is TOO_LARGE). */
export const READ_MAX = 64 * 1024 * 1024;
/** exec's default cap on stdout, and on stderr, each. */
export const EXEC_OUTPUT_MAX = 16 * 1024 * 1024;

/** A run's folder: every path is relative to its root. */
export interface Workspace {
  /** The bytes of file `path`, or `length` of them from `offset` (a range past the end gives what is there). */
  read(path: string, range?: { readonly offset?: number; readonly length?: number }): Promise<Uint8Array>;
  /** File `path` replaced by `data` (a string is UTF-8), atomically; its parent directories made. An existing file keeps
   *  its mode. */
  write(path: string, data: Uint8Array | string): Promise<void>;
  /** `data` added at the end of file `path`; the file and its parents made when absent. */
  append(path: string, data: Uint8Array | string): Promise<void>;
  /** What is at `path`, a link followed, or undefined when nothing is there. "" is the root. */
  stat(path: string): Promise<Stat | undefined>;
  /** The files and directories in directory `dir` ("" or "." for the root), sorted by name. */
  list(dir: string): Promise<Entry[]>;
  /** Directory `dir` made, with its parents (mkdir -p); one already there is fine. */
  mkdir(dir: string): Promise<void>;
  /** Lines matching the regex `pattern` (JavaScript syntax), in files under `options.path`, binary files skipped. */
  grep(pattern: string, options?: GrepOptions): Promise<GrepResult>;
  /** `path` removed: a file, an empty directory, or with `recursive` a whole tree. Absent is NOT_FOUND unless `force`.
   *  The root itself is never removed. */
  remove(path: string, options?: { readonly recursive?: boolean; readonly force?: boolean }): Promise<void>;
  /** `argv` run (a program and its arguments, not a shell line) in its own process group. Nothing it starts outlives
   *  it. A nonzero exit is a result, not an error; a program that is not there is NOT_FOUND. */
  exec(argv: readonly string[], options: ExecOptions): Promise<ExecResult>;
  /** Background programs: the computer's process calls. */
  readonly process: Processes;
}
