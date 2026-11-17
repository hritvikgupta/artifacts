// AgentRun's pi file environment over a Workspace (serve src/workspace/pi-env.ts, 0.1.0-beta.38: piEnv, fileTools,
// bashTool), with the kernel's exitCodeOf (run-adapters src/kernel/registry/hands.ts) beside it. Changed for Artifacts,
// whose computer is the run's alone: a path may be any file of the computer (serve's refuses one outside the run's
// folder), and pi's tools are given as pi ships them (serve's fileTools reworded their refusals), read marked safe to
// run again after a restart. Left out: readAnywhereInComputer (an image read outside the folder), which needs serve's
// result blocks.
//
// pi's file environment over a Workspace: pi's own read, write and edit tools, and its bash, run on the computer's
// Workspace (its root "/", the whole computer) without knowing which. One environment for every place, so a tool's
// arguments, output and words are pi's wherever the computer is.
//
// Paths. The model's working directory is `cwd`: the run's folder in the computer. A relative path is resolved against
// it (posix); an absolute one is taken as it is, anywhere in the computer. `~` and a `file:` URL are not paths here.
//
// bash. A command runs as `bash -c <command>` (sh where there is no bash) through Workspace.exec, in `cwd`, with the
// environment it is given and nothing of this process's. Its output streams to pi as it comes; past pi's spill
// thresholds the whole output goes to .agentrun/output/<id> in the run's folder, which the model reads with read. A
// program a signal ended answers 128 + its number, as pi's own environment does.
import { randomBytes } from "node:crypto";
import { constants } from "node:os";
import { posix } from "node:path";
import type { Context } from "@earendil-works/chord/context";
import type { ToolRegistration } from "@earendil-works/pi-durable";
import {
  type BinaryReader, err, ExecutionError, type ExecutionEnv, FileError, type FileErrorCode, type FileInfo, LineScanner, ok, type Result,
  type ShellExecOptions, type ShellExecResult, StreamDecoder,
} from "@earendil-works/pi-durable/env";
import { CodingTools } from "@earendil-works/pi-durable/tools";
import { portPath, relativePath } from "./paths.js";
import { type Stat, type Workspace, WorkspaceError } from "./workspace.js";

/** Where a long bash output is spilled whole, in the run's folder. */
export const OUTPUT_DIR = ".agentrun/output";
/** How much of a spill is held before it is appended to its file. */
const SPILL_FLUSH_BYTES = 1024 * 1024;
/** How much one step of a line scan reads. */
const SCAN_CHUNK = 1024 * 1024;

/** The exit code a shell would report: the code, or 128 + n for signal n (any signal the system names); undefined when
 *  it is not known. (The kernel's exitCodeOf.) */
export function exitCodeOf(result: { readonly exitCode: number | null; readonly signal: string | null; readonly timedOut: boolean }): number | undefined {
  if (result.exitCode !== null) return result.exitCode;
  if (result.signal === null) return undefined;
  const n = (constants.signals as Readonly<Record<string, number | undefined>>)[`SIG${result.signal.replace(/^SIG/, "")}`];
  return n === undefined ? undefined : 128 + n;
}

/** A path a call gave that is no path of the computer: `~` or a `file:` URL (nothing expands them here), or a NUL in it. */
class NotAPath extends FileError {
  constructor(path: string) {
    super("invalid", `${path}: not a path in the computer: give an absolute path, or one relative to the working directory`, path);
    this.name = "NotAPath";
  }
}

export type PiEnvOptions = {
  /** The model's working directory: the run's folder, its absolute path in the computer. */
  readonly cwd: string;
  /** bash's whole environment: nothing of this process's is passed. */
  readonly env: Readonly<Record<string, string>>;
  /** Shell text bash runs before each command string. */
  readonly prelude?: string;
  /** bash's deadline when a call names none, in seconds. */
  readonly defaultTimeoutS: number;
  /** Each command's network. */
  readonly network?: "deny";
};

const CODES: Partial<Record<WorkspaceError["code"], FileErrorCode>> = { NOT_FOUND: "not_found", REFUSED: "permission_denied", ESCAPE: "permission_denied", TOO_LARGE: "invalid", EXISTS: "invalid" };

let envs = 0;

/** pi's ExecutionEnv over `workspace`, the whole computer (its root "/"), its working directory `options.cwd`. */
export function piEnv(workspace: Workspace, options: PiEnvOptions): ExecutionEnv {
  const id = `workspace-${++envs}`;
  const cwd = posix.resolve(options.cwd);
  /** The run's spill folder, relative to the computer's root. */
  const outputDir = posix.join(cwd, OUTPUT_DIR).slice(1);

  /** `path` relative to the computer's root, for the port, or the refusal of one that is no path there. */
  const relative = (path: string): Result<string, FileError> => {
    const port = portPath(path, cwd);
    if (port === undefined) return err(new NotAPath(path));
    try {
      return ok(relativePath(port));
    } catch {
      return err(new NotAPath(path));
    }
  };
  /** `path` as the model's absolute path in the computer, or the refusal of one that is no path there. */
  const absolute = (path: string): Result<string, FileError> => {
    const rel = relative(path);
    return rel.ok ? ok(`/${rel.value}`) : rel;
  };
  /** A port failure as pi's FileError, naming the path as the model named it. */
  const failure = (error: unknown, path: string): FileError => {
    if (error instanceof FileError) return error;
    if (error instanceof WorkspaceError) {
      if (error.code === "NOT_FOUND") return new FileError("not_found", `ENOENT: no such file or directory, open '${path}'`, path, error);
      return new FileError(CODES[error.code] ?? "unknown", `${path}: ${error.message}`, path, error);
    }
    return new FileError("unknown", `${path}: ${(error as Error)?.message ?? String(error)}`, path);
  };
  /** `use` on the port's path of `path`, its failure as pi's. */
  async function on<T>(path: string, use: (rel: string, abs: string) => Promise<T>): Promise<Result<T, FileError>> {
    const abs = absolute(path);
    if (!abs.ok) return abs;
    const rel = relative(abs.value);
    if (!rel.ok) return rel;
    try {
      return ok(await use(rel.value, abs.value));
    } catch (error) {
      return err(failure(error, abs.value));
    }
  }
  const infoOf = (stat: Stat, abs: string): FileInfo => ({
    name: posix.basename(abs), path: abs, kind: stat.kind === "dir" ? "directory" : stat.kind === "link" ? "symlink" : "file", size: stat.size, mtimeMs: stat.mtimeMs,
  });
  /** What is at `rel`, a file to read: not there, a folder, a link or anything else is refused as pi's. */
  const fileAt = async (rel: string, abs: string): Promise<Stat> => {
    if (rel === "") throw new FileError("is_directory", `EISDIR: illegal operation on a directory, read '${abs}'`, abs);
    const stat = await workspace.stat(rel);
    if (stat === undefined) throw new FileError("not_found", `ENOENT: no such file or directory, open '${abs}'`, abs);
    if (stat.kind === "dir") throw new FileError("is_directory", `EISDIR: illegal operation on a directory, read '${abs}'`, abs);
    if (stat.kind !== "file") throw new FileError("permission_denied", `${abs}: refused: it is not a regular file`, abs);
    return stat;
  };
  const unoffered = (name: string) => async (): Promise<Result<never, FileError>> =>
    err(new FileError("not_supported", `${name} is not offered here: the run's file tools read, write and edit, and bash runs commands`));

  const reader = (rel: string, abs: string): BinaryReader => ({
    info: async () => {
      try {
        return ok(infoOf(await fileAt(rel, abs), abs));
      } catch (error) {
        return err(failure(error, abs));
      }
    },
    read: async (offset, length) => {
      try {
        return ok(await workspace.read(rel, { offset, length }));
      } catch (error) {
        return err(failure(error, abs));
      }
    },
    scanLines: async ({ startLine, endLine }) => {
      try {
        const scanner = new LineScanner(startLine, endLine);
        for (let offset = 0; ;) {
          const chunk = await workspace.read(rel, { offset, length: SCAN_CHUNK });
          if (chunk.length === 0) break;
          scanner.push(chunk);
          offset += chunk.length;
          if (chunk.length < SCAN_CHUNK) break;
        }
        return ok(scanner.finish());
      } catch (error) {
        return err(failure(error, abs));
      }
    },
    close: async () => undefined,
  });

  async function exec(command: string | readonly string[], given: ShellExecOptions | undefined, context: Context): Promise<Result<ShellExecResult, ExecutionError>> {
    const where = relative(given?.cwd ?? cwd);
    if (!where.ok) return err(new ExecutionError("spawn_error", `Working directory is not a path in the computer: ${given?.cwd}\nCannot execute bash commands.`));
    const timeoutS = given?.timeout ?? options.defaultTimeoutS;
    const decoders = { stdout: new StreamDecoder(), stderr: new StreamDecoder() };
    let callbackError: ExecutionError | undefined;
    const emit = (text: string, stream: "stdout" | "stderr"): void => {
      if (text === "" || given?.onOutput === undefined || callbackError !== undefined) return;
      try {
        given.onOutput(text, context, { stream });
      } catch (error) {
        callbackError = new ExecutionError("callback_error", (error as Error)?.message ?? String(error), error as Error);
      }
    };
    // The spill: the output held until it passes pi's thresholds, then all of it appended to its file, in order.
    const spill = given?.spill;
    let seenBytes = 0;
    let seenNewlines = 0;
    let held: Buffer[] = [];
    let heldBytes = 0;
    let spillRel: string | undefined;
    let flushing: Promise<void> = Promise.resolve();
    let spillError: unknown;
    const flush = (): void => {
      if (spillRel === undefined || heldBytes === 0) return;
      const data = Buffer.concat(held);
      held = [];
      heldBytes = 0;
      const to = spillRel;
      flushing = flushing.then(() => workspace.append(to, data)).catch((error: unknown) => { spillError ??= error; });
    };
    const keep = (chunk: Uint8Array): void => {
      if (spill === undefined || chunk.length === 0) return;
      held.push(Buffer.from(chunk));
      heldBytes += chunk.length;
      if (spillRel === undefined) {
        seenBytes += chunk.length;
        for (let at = chunk.indexOf(0x0a); at !== -1; at = chunk.indexOf(0x0a, at + 1)) seenNewlines++;
        const lines = seenNewlines + (chunk[chunk.length - 1] === 0x0a ? 0 : 1);
        if (seenBytes <= spill.afterBytes && lines <= spill.afterLines) return;
        spillRel = `${outputDir}/${randomBytes(8).toString("hex")}.log`;
      }
      if (heldBytes >= SPILL_FLUSH_BYTES) flush();
    };
    const run = (argv: readonly string[]) => workspace.exec(argv, {
      cwd: where.value, env: { ...options.env, ...(given?.env ?? {}) }, timeoutMs: Math.max(1, Math.round(timeoutS * 1000)), maxOutput: 0,
      ...(context.abortSignal ? { signal: context.abortSignal } : {}), ...(options.network ? { network: options.network } : {}),
      onOutput: ({ stream, data }) => {
        emit(decoders[stream].decode(data), stream);
        keep(data);
      },
    });
    const line = typeof command === "string" ? `${options.prelude ?? ""}${command}` : undefined;
    const argvs = line !== undefined ? [["bash", "-c", line], ["sh", "-c", line]] : [[...command]];
    let ran: Awaited<ReturnType<typeof run>> | undefined;
    try {
      for (const argv of argvs) {
        try {
          ran = await run(argv);
          break;
        } catch (error) {
          if (!(error instanceof WorkspaceError && error.code === "NOT_FOUND" && argv !== argvs.at(-1))) throw error;
        }
      }
    } catch (error) {
      flush();
      await flushing;
      if (context.abortSignal?.aborted) {
        const aborted = new ExecutionError("aborted", "aborted");
        if (spillRel !== undefined) aborted.spillPath = `/${spillRel}`;
        return err(aborted);
      }
      return err(new ExecutionError("spawn_error", (error as Error)?.message ?? String(error), error as Error));
    }
    emit(decoders.stdout.decode(), "stdout");
    emit(decoders.stderr.decode(), "stderr");
    flush();
    await flushing;
    if (callbackError) return err(callbackError);
    const spillPath = spillRel === undefined ? undefined : `/${spillRel}`;
    if (ran!.timedOut) {
      const timedOut = new ExecutionError("timeout", `timeout:${given?.timeout}`);
      if (spillPath !== undefined) timedOut.spillPath = spillPath;
      return err(timedOut);
    }
    if (spillError !== undefined) return err(new ExecutionError("unknown", `Failed to preserve complete shell output: ${(spillError as Error)?.message ?? String(spillError)}`, spillError as Error));
    // The kernel's one rule: the code, or 128 + n for signal n; 1 when neither is known, as pi's own environment says.
    const exitCode = exitCodeOf({ exitCode: ran!.code, signal: ran!.signal, timedOut: ran!.timedOut }) ?? 1;
    return ok({ exitCode, ...(spillPath === undefined ? {} : { spillPath }) });
  }

  return {
    id,
    cwd,
    absolutePath: async (path) => absolute(path),
    joinPath: async (parts) => ok(posix.join(...parts)),
    // The mutation queue then keys a file by its absolute path: the port follows no link, so that is the file.
    canonicalPath: unoffered("canonicalPath"),
    exists: async (path) => {
      const found = await on(path, async (rel) => (await workspace.stat(rel)) !== undefined);
      // A path that cannot be checked is there: the operation that follows says why.
      return found.ok ? found : found.error instanceof NotAPath ? found : ok(true);
    },
    fileInfo: (path) => on(path, async (rel, abs) => {
      const stat = rel === "" ? await workspace.stat("") : await workspace.stat(rel);
      if (stat === undefined) throw new FileError("not_found", `ENOENT: no such file or directory, open '${abs}'`, abs);
      return infoOf(stat, abs);
    }),
    readTextFile: (path) => on(path, async (rel, abs) => {
      await fileAt(rel, abs);
      return Buffer.from(await workspace.read(rel)).toString("utf8");
    }),
    readBinaryFile: (path) => on(path, async (rel, abs) => {
      await fileAt(rel, abs);
      return workspace.read(rel);
    }),
    openBinaryReader: (path) => on(path, async (rel, abs) => {
      await fileAt(rel, abs);
      return reader(rel, abs);
    }),
    openTextLineReader: unoffered("openTextLineReader"),
    readTextLines: unoffered("readTextLines"),
    writeFile: (path, content) => on(path, async (rel, abs) => {
      if (rel === "") throw new FileError("is_directory", `${abs}: is the computer's root folder, not a file`, abs);
      await workspace.write(rel, content);
    }),
    appendFile: (path, content) => on(path, (rel) => workspace.append(rel, content)),
    createDir: (path) => on(path, (rel) => workspace.mkdir(rel)),
    remove: (path, options) => on(path, (rel) => workspace.remove(rel, { ...(options?.recursive ? { recursive: true } : {}), ...(options?.force ? { force: true } : {}) })),
    listDir: (path) => on(path, async (rel, abs) => (await workspace.list(rel)).map((entry) => ({
      name: entry.name, path: posix.join(abs, entry.name), kind: entry.kind === "dir" ? "directory" as const : "file" as const, size: entry.size, mtimeMs: 0,
    }))),
    truncateFile: unoffered("truncateFile"),
    flushFile: unoffered("flushFile"),
    renameFile: unoffered("renameFile"),
    openDirReader: unoffered("openDirReader"),
    watch: unoffered("watch"),
    createTempDir: unoffered("createTempDir"),
    createTempFile: unoffered("createTempFile"),
    exec,
    cleanup: async () => undefined,
  };
}

/** pi's bash, as pi ships it. */
export function bashTool(): ToolRegistration {
  const bash = (CodingTools.tools ?? []).find((tool) => tool.name === "bash");
  if (bash === undefined) throw new Error("pi's coding tools carry no bash");
  return bash;
}

/** pi's read, write and edit, as pi ships them, read marked safe to run again: a read changes nothing, so a call a
 *  restart cut off runs again instead of being answered as interrupted. Nothing else of a tool is changed. */
export function fileTools(): ToolRegistration[] {
  return ((CodingTools.tools ?? []) as readonly ToolRegistration[]).filter((tool) => tool.name !== "bash").map((tool) => (tool.name === "read" ? { ...tool, replay: "safe" as const } : tool));
}
