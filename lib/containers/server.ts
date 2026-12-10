import type { ContainerStatus } from "@/lib/types";

/**
 * Server-only container manager.
 *
 * Two kinds of containers:
 * - Workstations (one per agent): long-lived personal machines, reused across
 *   turns, gently reaped after a longer idle window.
 * - Runtime sandboxes (one per chat): ephemeral code-execution containers
 *   with a short idle TTL (5-10 minutes by default).
 *
 * The Docker CLI is the driver; a clearly-labelled local fallback exists for
 * development machines without Docker (opt-in via KODA_SANDBOX_LOCAL_FALLBACK).
 */

type ManagedContainer = {
  key: string;
  name: string;
  image: string;
  persistent: boolean;
  driver: "docker" | "local";
  lastUsedAt: number;
  /** Local-fallback scratch directory. */
  dir?: string;
};

type Probe = {
  kind: "docker" | "local" | "unavailable";
  checkedAt: number;
  detail?: string;
};

const DEFAULT_IMAGE =
  process.env.KODA_CONTAINER_IMAGE?.trim() || "python:3.12-slim";

/** Idle TTL for ephemeral chat runtime containers (default: 10 minutes). */
const RUNTIME_TTL_MS = clampEnvMs("KODA_CONTAINER_IDLE_MS", 5 * 60_000, 30 * 60_000, 10 * 60_000);

/** Idle TTL for agent workstations (default: 30 minutes). */
const WORKSTATION_TTL_MS = clampEnvMs(
  "KODA_WORKSTATION_IDLE_MS",
  5 * 60_000,
  24 * 60 * 60_000,
  30 * 60_000,
);

const PROBE_TTL_MS = 30_000;
const DOCKER_TIMEOUT_MS = 20_000;
const MAX_OUTPUT_BYTES = 1_000_000;

const globalForContainers = globalThis as unknown as {
  kodaContainers?: Map<string, ManagedContainer>;
  kodaContainerProbe?: Probe;
  kodaReaperTimer?: ReturnType<typeof setInterval>;
  kodaAdopted?: boolean;
};

function clampEnvMs(name: string, min: number, max: number, fallback: number) {
  const raw = Number(process.env[name]);
  if (!Number.isFinite(raw) || raw <= 0) return fallback;
  return Math.min(max, Math.max(min, Math.floor(raw)));
}

function containers() {
  if (!globalForContainers.kodaContainers) {
    globalForContainers.kodaContainers = new Map();
  }
  return globalForContainers.kodaContainers;
}

function sanitizeKey(key: string) {
  return (
    key
      .toLowerCase()
      .replace(/[^a-z0-9_.-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "adhoc"
  );
}

function containerName(key: string) {
  return `koda-ws-${sanitizeKey(key)}`;
}

/* ------------------------------- process exec ------------------------------ */

type ExecOutput = {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut?: boolean;
};

async function execFile(
  command: string,
  args: string[],
  options: { timeoutMs?: number; stdin?: string; maxBytes?: number } = {},
): Promise<ExecOutput> {
  const { execFile: nodeExecFile } = await import("node:child_process");
  return new Promise<ExecOutput>((resolve) => {
    const child = nodeExecFile(
      command,
      args,
      {
        timeout: options.timeoutMs ?? DOCKER_TIMEOUT_MS,
        maxBuffer: options.maxBytes ?? MAX_OUTPUT_BYTES,
        killSignal: "SIGKILL",
        env: process.env,
      },
      (error, stdout, stderr) => {
        const code =
          error && typeof (error as { code?: number }).code === "number"
            ? (error as { code: number }).code
            : error
              ? 1
              : 0;
        const timedOut = Boolean(
          error && (error as { killed?: boolean }).killed,
        );
        resolve({
          stdout: stdout.toString(),
          stderr: stderr.toString(),
          exitCode: code,
          timedOut,
        });
      },
    );
    if (options.stdin !== undefined) {
      child.stdin?.write(options.stdin);
    }
    child.stdin?.end();
  });
}

/* --------------------------------- probe --------------------------------- */

export async function probeDriver(force = false): Promise<Probe> {
  const cached = globalForContainers.kodaContainerProbe;
  if (
    !force &&
    cached &&
    Date.now() - cached.checkedAt < PROBE_TTL_MS &&
    cached.kind !== "unavailable"
  ) {
    return cached;
  }
  const version = await execFile("docker", ["version", "--format", "{{.Server.Version}}"], {
    timeoutMs: 4_000,
    maxBytes: 4_000,
  });
  let probe: Probe;
  if (version.exitCode === 0 && version.stdout.trim()) {
    probe = { kind: "docker", checkedAt: Date.now(), detail: version.stdout.trim() };
  } else if (process.env.KODA_SANDBOX_LOCAL_FALLBACK === "1") {
    probe = {
      kind: "local",
      checkedAt: Date.now(),
      detail: "Docker unavailable; using the non-isolated local fallback.",
    };
  } else {
    probe = {
      kind: "unavailable",
      checkedAt: Date.now(),
      detail: version.stderr.trim().slice(0, 200) || "Docker is not reachable.",
    };
  }
  globalForContainers.kodaContainerProbe = probe;
  return probe;
}

export async function containersAvailable(): Promise<boolean> {
  const probe = await probeDriver();
  return probe.kind !== "unavailable";
}

/* -------------------------------- adoption -------------------------------- */

/**
 * Adopt containers left behind by a previous server process so workstations
 * survive restarts and orphans still get reaped.
 */
async function adoptExistingContainers() {
  if (globalForContainers.kodaAdopted) return;
  globalForContainers.kodaAdopted = true;
  const probe = await probeDriver();
  if (probe.kind !== "docker") return;
  const listed = await execFile(
    "docker",
    ["ps", "-a", "--filter", "label=koda.managed=1", "--format", "{{.Names}}\t{{.Image}}\t{{.Label \"koda.key\"}}\t{{.Label \"koda.persistent\"}}"],
    { timeoutMs: 6_000 },
  );
  if (listed.exitCode !== 0) return;
  const now = Date.now();
  for (const line of listed.stdout.split("\n")) {
    const [name, image, key, persistent] = line.trim().split("\t");
    if (!name || !key) continue;
    if (containers().has(key)) continue;
    containers().set(key, {
      key,
      name,
      image: image || DEFAULT_IMAGE,
      persistent: persistent === "1",
      driver: "docker",
      lastUsedAt: now,
    });
  }
}

/* -------------------------------- reaper ---------------------------------- */

function startReaper() {
  if (globalForContainers.kodaReaperTimer) return;
  globalForContainers.kodaReaperTimer = setInterval(() => {
    void reapIdleContainers();
  }, 60_000);
  // The interval should never hold the process open.
  (globalForContainers.kodaReaperTimer as unknown as { unref?: () => void }).unref?.();
}

async function reapIdleContainers() {
  const now = Date.now();
  const entries = [...containers().values()];
  const expired = entries.filter((entry) => {
    const ttl = entry.persistent ? WORKSTATION_TTL_MS : RUNTIME_TTL_MS;
    return now - entry.lastUsedAt > ttl;
  });
  for (const entry of expired) {
    containers().delete(entry.key);
    if (entry.driver === "docker") {
      await execFile("docker", ["rm", "-f", entry.name], { timeoutMs: 10_000 }).catch(
        () => undefined,
      );
    } else if (entry.dir) {
      const fs = await import("node:fs/promises");
      await fs.rm(entry.dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

function touch(entry: ManagedContainer) {
  entry.lastUsedAt = Date.now();
  startReaper();
}

/* ------------------------------ ensure / exec ------------------------------ */

export type EnsureInput = {
  key: string;
  image?: string;
  /** Workstations persist longer and survive restarts by name. */
  persistent: boolean;
};

export type ExecInput = EnsureInput & {
  command: string;
  /** Working directory inside the container. */
  workdir?: string;
  timeoutMs?: number;
  stdin?: string;
};

export type ExecResult = {
  driver: "docker" | "local";
  image: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
};

async function ensureDockerContainer(
  key: string,
  image: string,
  persistent: boolean,
): Promise<ManagedContainer> {
  const name = containerName(key);
  const inspect = await execFile("docker", ["inspect", name, "--format", "{{.State.Running}}"], {
    timeoutMs: 6_000,
    maxBytes: 4_000,
  });
  if (inspect.exitCode === 0) {
    const running = inspect.stdout.trim() === "true";
    if (!running) {
      await execFile("docker", ["start", name], { timeoutMs: 15_000 });
    }
    const entry: ManagedContainer = {
      key,
      name,
      image,
      persistent,
      driver: "docker",
      lastUsedAt: Date.now(),
    };
    containers().set(key, entry);
    return entry;
  }
  // Not present (or inspect failed): create it. `docker run` pulls the image
  // on first use, so the first creation can take a while.
  const run = await execFile(
    "docker",
    [
      "run",
      "-d",
      "--name",
      name,
      "--label",
      "koda.managed=1",
      "--label",
      `koda.key=${sanitizeKey(key)}`,
      "--label",
      `koda.persistent=${persistent ? "1" : "0"}`,
      "--memory",
      "512m",
      "--pids-limit",
      "512",
      "--stop-timeout",
      "5",
      "-w",
      "/workspace",
      image,
      "sleep",
      "infinity",
    ],
    { timeoutMs: 180_000, maxBytes: 4_000 },
  );
  if (run.exitCode !== 0) {
    const detail = run.stderr.trim().slice(0, 300) || "docker run failed";
    throw new Error(`Could not start the container: ${detail}`);
  }
  const entry: ManagedContainer = {
    key,
    name,
    image,
    persistent,
    driver: "docker",
    lastUsedAt: Date.now(),
  };
  containers().set(key, entry);
  return entry;
}

async function ensureLocalContainer(
  key: string,
  persistent: boolean,
): Promise<ManagedContainer> {
  const fs = await import("node:fs/promises");
  const path = await import("node:path");
  const os = await import("node:os");
  const dir = path.join(os.tmpdir(), `koda-sandbox-${sanitizeKey(key)}`);
  await fs.mkdir(dir, { recursive: true });
  const entry: ManagedContainer = {
    key,
    name: dir,
    image: "local",
    persistent,
    driver: "local",
    lastUsedAt: Date.now(),
    dir,
  };
  containers().set(key, entry);
  return entry;
}

export async function ensureContainer(
  input: EnsureInput,
): Promise<ManagedContainer> {
  await adoptExistingContainers();
  const probe = await probeDriver();
  if (probe.kind === "unavailable") {
    throw new Error(
      `Code execution needs Docker, and Docker is not reachable. ${probe.detail ?? ""}`.trim(),
    );
  }
  const image = input.image?.trim() || DEFAULT_IMAGE;
  const existing = containers().get(input.key);
  if (
    existing &&
    existing.driver === probe.kind &&
    (probe.kind === "local" || existing.image === image)
  ) {
    touch(existing);
    return existing;
  }
  if (probe.kind === "local") {
    const entry = await ensureLocalContainer(input.key, input.persistent);
    touch(entry);
    return entry;
  }
  if (existing) {
    // Image changed (or driver switched): replace the container.
    await execFile("docker", ["rm", "-f", existing.name], { timeoutMs: 10_000 });
    containers().delete(input.key);
  }
  const entry = await ensureDockerContainer(input.key, image, input.persistent);
  touch(entry);
  return entry;
}

function clip(text: string, max: number) {
  if (text.length <= max) return { text, truncated: false };
  return { text: text.slice(0, max), truncated: true };
}

export async function execInContainer(input: ExecInput): Promise<ExecResult> {
  const entry = await ensureContainer(input);
  const started = Date.now();
  const timeoutMs = Math.min(Math.max(input.timeoutMs ?? 60_000, 1_000), 180_000);

  let output: ExecOutput;
  if (entry.driver === "docker") {
    const workdir = input.workdir?.trim() || "/workspace";
    output = await execFile(
      "docker",
      [
        "exec",
        "-w",
        workdir,
        ...(input.stdin !== undefined ? ["-i"] : []),
        entry.name,
        "sh",
        "-c",
        input.command,
      ],
      { timeoutMs, stdin: input.stdin },
    );
  } else {
    // Local fallback: no isolation, executed in a scratch directory.
    const { execFile: nodeExecFile } = await import("node:child_process");
    output = await new Promise<ExecOutput>((resolve) => {
      const child = nodeExecFile(
        "/bin/sh",
        ["-c", `cd '${entry.dir ?? "/tmp"}' && ${input.command}`],
        {
          timeout: timeoutMs,
          maxBuffer: MAX_OUTPUT_BYTES,
          killSignal: "SIGKILL",
        },
        (error, stdout, stderr) => {
          resolve({
            stdout: stdout.toString(),
            stderr: stderr.toString(),
            exitCode: error ? 1 : 0,
            timedOut: Boolean(error && (error as { killed?: boolean }).killed),
          });
        },
      );
      if (input.stdin !== undefined) child.stdin?.write(input.stdin);
      child.stdin?.end();
    });
  }

  touch(entry);
  const stdout = clip(output.stdout, 20_000);
  const stderr = clip(output.stderr, 8_000);
  return {
    driver: entry.driver,
    image: entry.image,
    stdout: stdout.text,
    stderr: stderr.text,
    exitCode: output.exitCode,
    timedOut: Boolean(output.timedOut),
    durationMs: Date.now() - started,
    ...(stdout.truncated ? { stdoutTruncated: true } : {}),
    ...(stderr.truncated ? { stderrTruncated: true } : {}),
  } as ExecResult & { stdoutTruncated?: boolean; stderrTruncated?: boolean };
}

export async function readFileInContainer(
  input: EnsureInput & { path: string; maxBytes?: number },
): Promise<{ content: string; bytes: number; truncated: boolean }> {
  const clean = input.path.trim().replace(/'/g, "'\\''");
  const result = await execInContainer({
    ...input,
    command: `cat '${clean}'`,
    timeoutMs: 15_000,
  });
  if (result.exitCode !== 0) {
    throw new Error(
      `Could not read ${input.path}: ${result.stderr.trim().slice(0, 160) || "not found"}`,
    );
  }
  const max = Math.min(input.maxBytes ?? 400_000, 2_000_000);
  return {
    content: result.stdout.slice(0, max),
    bytes: Buffer.byteLength(result.stdout, "utf8"),
    truncated: result.stdout.length > max,
  };
}

export async function stopContainer(key: string): Promise<boolean> {
  const entry = containers().get(key);
  containers().delete(key);
  if (!entry) return true;
  if (entry.driver === "docker") {
    const result = await execFile("docker", ["rm", "-f", entry.name], {
      timeoutMs: 15_000,
    });
    return result.exitCode === 0;
  }
  if (entry.dir) {
    const fs = await import("node:fs/promises");
    await fs.rm(entry.dir, { recursive: true, force: true }).catch(() => undefined);
  }
  return true;
}

export async function containerStatus(
  input: EnsureInput,
): Promise<ContainerStatus> {
  const probe = await probeDriver();
  const ttl = input.persistent ? WORKSTATION_TTL_MS : RUNTIME_TTL_MS;
  const base: ContainerStatus = {
    key: input.key,
    driver: probe.kind,
    image: input.image?.trim() || DEFAULT_IMAGE,
    persistent: input.persistent,
    running: false,
    idleTtlMs: ttl,
    ...(probe.kind === "unavailable" ? { error: probe.detail } : {}),
  };
  const entry = containers().get(input.key);
  if (!entry) return base;
  return {
    ...base,
    running: true,
    driver: entry.driver,
    image: entry.image,
    lastUsedAt: new Date(entry.lastUsedAt).toISOString(),
    expiresAt: new Date(entry.lastUsedAt + ttl).toISOString(),
  };
}

export const CONTAINER_DEFAULTS = {
  image: DEFAULT_IMAGE,
  runtimeTtlMs: RUNTIME_TTL_MS,
  workstationTtlMs: WORKSTATION_TTL_MS,
};

export function workstationKey(agentId: string) {
  return `agent-${agentId}`;
}

export function runtimeKey(chatId: string) {
  return `chat-${chatId}`;
}
