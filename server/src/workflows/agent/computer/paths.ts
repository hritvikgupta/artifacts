// AgentRun's relative-path rule (serve src/workspace/paths.ts, 0.1.0-beta.38): relativeSegments and relativePath
// unchanged; portPath changed for Artifacts, whose Agents use any file of the run's computer (the computer is the run's
// alone), not only its folder. The rest of that file (the folder layout under serve's data directory) is serve's own.
//
// A Workspace takes paths relative to its root only. relativeSegments is the rule it checks them by. A tool call's
// path (absolute, or relative to the Agent's working directory) becomes one by portPath, for pi's environment
// (pi-env.ts) over the workspace of the whole computer (its root "/").
import { posix } from "node:path";
import { WorkspaceError } from "./workspace.js";

/** `path`'s segments, checked: relative, normalized, staying in the root. ESCAPE otherwise. */
export function relativeSegments(path: string): string[] {
  const refuse = (why: string): never => { throw new WorkspaceError("ESCAPE", `${JSON.stringify(path)} ${why}: a workspace path is relative to its root and stays in it`, { path: String(path) }); };
  if (typeof path !== "string") return refuse("is not a string");
  if (path === "" || path === ".") return [];
  if (path.includes("\0")) return refuse("holds a NUL");
  if (path.includes("\\")) return refuse("holds a backslash");
  if (path.startsWith("/")) return refuse("is absolute");
  const segments = path.split("/");
  for (const segment of segments) {
    if (segment === "") refuse("has an empty segment");
    if (segment === "." || segment === "..") refuse(`has a "${segment}" segment`);
  }
  return segments;
}

/** `path` checked by relativeSegments and joined again: "" for the root. */
export const relativePath = (path: string): string => relativeSegments(path).join("/");

/**
 * `given`, a path a tool call gave, as the port's path relative to the computer's root ("" for the root itself), or
 * undefined when it is not a path: `~` and a `file:` URL (no shell expands them here), or one holding a NUL. A relative
 * path is resolved against `cwd`, the working directory (lexically, posix).
 */
export function portPath(given: string, cwd: string): string | undefined {
  if (typeof given !== "string" || /^(~|file:)/.test(given) || given.includes("\0")) return undefined;
  return posix.resolve(cwd, given).slice(1);
}
