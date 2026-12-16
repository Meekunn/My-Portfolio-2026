import assert from "node:assert/strict";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { test } from "node:test";
import { build } from "vite";

test("production preserves unreferenced journal uploads and excludes sample images", async () => {
  const workspace = process.cwd();
  const scratchRoot = resolve(workspace, "node_modules");
  const scratch = mkdtempSync(join(scratchRoot, ".journal-build-test-"));
  const publicDir = join(scratch, "public");
  const output = join(scratch, "output");
  const image = "journal-images/img_6528.jpeg";
  const unreferenced = "journal-images/unreferenced-regression.jpeg";
  const sample = "journal-sample-images/regression-sample.jpeg";

  try {
    cpSync("public", publicDir, { recursive: true });
    copyFileSync(join(publicDir, image), join(publicDir, unreferenced));
    mkdirSync(join(publicDir, "journal-sample-images"), { recursive: true });
    copyFileSync(join(publicDir, image), join(publicDir, sample));

    await build({
      publicDir,
      logLevel: "error",
      build: { outDir: relative(workspace, output) },
    });

    assert.deepEqual(readFileSync(join(output, image)), readFileSync(join(publicDir, image)));
    assert.deepEqual(readFileSync(join(output, unreferenced)), readFileSync(join(publicDir, unreferenced)));
    assert.equal(existsSync(join(output, sample)), false);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
