// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const dist = fileURLToPath(new URL('../dist', import.meta.url));

const STATIC = /(?:\bfrom|\bimport)\s*(["'])([^"'\n]+)\1/g;
const DYNAMIC = /\bimport\s*\(\s*(["'])([^"'\n]+)\1\s*\)/g;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

export function bareImports(source: string): string[] {
  const found = [...source.matchAll(STATIC), ...source.matchAll(DYNAMIC)].map((m) => m[2] ?? '');
  return found.filter((specifier) => !/^(\.\/|\.\.\/|\/)/.test(specifier));
}

describe('bareImports', () => {
  it('flags module specifiers the browser cannot resolve', () => {
    const source = [
      'import { a } from "@mediapipe/tasks-vision";',
      "import b from 'lodash';",
      'export { c } from "vitals";',
      'const d = await import("@mediapipe/tasks-vision");',
      'import "side-effect";',
      'import e from "https://cdn.example.com/x.js";',
    ].join('\n');
    expect(bareImports(source)).toEqual([
      '@mediapipe/tasks-vision',
      'lodash',
      'vitals',
      'side-effect',
      'https://cdn.example.com/x.js',
      '@mediapipe/tasks-vision',
    ]);
  });

  it('accepts relative and root-relative paths and computed imports', () => {
    const source = [
      'import { a } from "./a.js";',
      'import { b } from "../b.js";',
      'import c from "/vitals/c.js";',
      'await import(url);',
      'await import(`${base}/wasm_exec.js`);',
      'const text = "data from the server";',
    ].join('\n');
    expect(bareImports(source)).toEqual([]);
  });
});

describe('published dist/', () => {
  it('exists: run npm run build in packages/vitals-web', () => {
    expect(statSync(join(dist, 'index.js')).isFile()).toBe(true);
    expect(statSync(join(dist, 'worker', 'sensor.worker.js')).isFile()).toBe(true);
  });

  it('has no import by bare specifier in any .js file of the module', () => {
    const vendored = join(dist, 'assets');
    const offenders = files(dist)
      .filter((path) => path.endsWith('.js') && !path.startsWith(vendored))
      .flatMap((path) => bareImports(readFileSync(path, 'utf8')).map((s) => `${relative(dist, path)}: ${s}`));
    expect(offenders).toEqual([]);
  });

  it('bundles MediaPipe into the worker instead of importing it', () => {
    const worker = readFileSync(join(dist, 'worker', 'sensor.worker.js'), 'utf8');
    expect(worker.length).toBeGreaterThan(100_000);
  });
});
