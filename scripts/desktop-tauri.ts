#!/usr/bin/env node
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { resolveSpawnCommand } from "@t3tools/shared/shell";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import { Command } from "effect/cli";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import desktop from "../apps/desktop/package.json" with { type: "json" };
import { stageRuntimeExternals } from "./build-cli-archive.ts";
import { stageResourceMonitor } from "./build-desktop-artifact.ts";
import { BRAND_ASSET_PATHS, resolveWebIconOverrides } from "./lib/brand-assets.ts";

class UnsupportedTauriHost extends Schema.TaggedError<UnsupportedTauriHost>()("UnsupportedTauriHost", {
  platform: Schema.String,
  arch: Schema.String,
}) {}

class TauriCommandFailed extends Schema.TaggedError<TauriCommandFailed>()("TauriCommandFailed", {
  command: Schema.String,
  exitCode: Schema.Int,
}) {}

const run = Effect.fn("desktop-tauri.run")(function* (cwd: string, tool: string, args: string[]) {
  const command = yield* resolveSpawnCommand(tool, args);
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const child = yield* spawner.spawn(ChildProcess.make(command.command, command.args, {
    cwd, shell: command.shell, stdin: "inherit", stdout: "inherit", stderr: "inherit",
  }));
  const exitCode = Number(yield* child.exitCode);
  if (exitCode !== 0) return yield* new TauriCommandFailed({ command: [tool, ...args].join(" "), exitCode });
});

export const runDesktopTauri = Effect.fn("desktop-tauri")(function* (mode: "dev" | "build") {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* path.fromFileUrl(new URL("..", import.meta.url));
  const cwd = path.join(root, "apps/desktop");
  const host = yield* HostProcess.Platform;
  const arch = yield* HostProcess.Architecture;
  const platform = host === "win32" ? "win" : host === "darwin" ? "mac" : host;
  if ((platform !== "win" && platform !== "mac" && platform !== "linux") || (arch !== "arm64" && arch !== "x64")) {
    return yield* new UnsupportedTauriHost({ platform: host, arch });
  }
  const bundle = platform === "mac" ? "dmg" : platform === "win" ? "nsis" : "deb";
  const icon = mode === "dev" ? BRAND_ASSET_PATHS.developmentUniversalIconPng : BRAND_ASSET_PATHS.productionLinuxIconPng;
  yield* run(cwd, "cargo", ["tauri", "icon", path.join(root, icon), "--output", "src-tauri/icons"]);
  yield* run(root, "vp", ["run", "--filter", "@t3tools/web", "build"]);
  yield* run(root, "vp", ["run", "--filter", "t3", "build"]);

  // Install outside the monorepo so pnpm cannot link runtime imports back into this checkout.
  const stage = yield* fs.makeTempDirectoryScoped({ prefix: "mixecode-tauri-" });
  yield* stageRuntimeExternals({ repoRoot: root, stageDir: stage, platform, arch, version: desktop.version });
  const payload = path.join(cwd, "src-tauri/payload");
  yield* fs.remove(payload, { recursive: true, force: true });
  const server = path.join(payload, "apps/server");
  yield* fs.makeDirectory(server, { recursive: true });
  yield* fs.copy(path.join(stage, "node_modules"), path.join(payload, "node_modules"));
  const dist = path.join(server, "dist");
  yield* fs.copy(path.join(root, "apps/server/dist"), dist);
  yield* fs.copy(path.join(root, "apps/web/dist"), path.join(dist, "client"));
  if (mode === "build") {
    for (const icon of resolveWebIconOverrides("production", "client")) {
      yield* fs.copyFile(path.join(root, icon.sourceRelativePath), path.join(dist, icon.targetRelativePath));
    }
  }
  yield* stageResourceMonitor({ repoRoot: root, stageResourcesDir: dist, platform, arch, verbose: true });
  const node = path.join(payload, platform === "win" ? "node.exe" : "node");
  yield* fs.copyFile(yield* HostProcess.ExecutablePath, node);
  if (platform !== "win") yield* fs.chmod(node, 0o755);

  const config = path.join(stage, "tauri.preview.conf.json");
  yield* fs.writeFileString(config, JSON.stringify({ productName: desktop.productName, version: desktop.version }));
  yield* run(cwd, "cargo", ["tauri", mode, "--config", config, ...(mode === "build" ? ["--bundles", bundle] : [])]);
}, Effect.scoped);

const command = Command.make("desktop-tauri").pipe(Command.withSubcommands([
  Command.make("dev", {}, () => runDesktopTauri("dev")),
  Command.make("build", {}, () => runDesktopTauri("build")),
]));

if (import.meta.main) {
  Command.run(command, { version: desktop.version }).pipe(Effect.provide(NodeServices.layer), NodeRuntime.runMain);
}
