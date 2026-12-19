import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

// Exercise the package commands, not a second copy of their flags. Keep broken
// TypeScript out of the extension, the Vitest suite and the real typecheck.
const root = mkdtempSync(join(tmpdir(), "lint-policy-"));
function write(file: string, source: string): void {
	const path = join(root, file);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, `${source}\n`);
}

function run(script: "lint" | "lint:fix", expected: number): string {
	const result = spawnSync("bun", ["run", "--silent", script], {
		cwd: root,
		encoding: "utf8",
		env: { ...process.env, NO_COLOR: "1" },
	});
	assert.ifError(result.error);
	const output = `${result.stdout}\n${result.stderr}`;
	assert.equal(result.status, expected, output);
	return output;
}

const violations: [string, string][] = [
	// Explicit errors in the original policy.
	["typescript(no-explicit-any)", "export type Unsafe = any;"],
	["typescript(no-non-null-assertion)", "export const unwrap = (x?: string) => x!;"],
	["eslint(prefer-const)", "export let fixed = 1;"],
	["typescript(consistent-type-imports)", 'import { Marker } from "./allowed.js"; export type T = Marker;'],
	["typescript(no-import-type-side-effects)", 'import { type Marker } from "./allowed.js"; export type T = Marker;'],
	// Recommended checks outside Bun's default correctness group.
	["eslint(eqeqeq)", "export const loose = (x: unknown) => x == 1;"],
	["eslint(radix)", 'export const parsed = parseInt("20");'],
	["eslint(array-callback-return)", "export const lost = [1].map(() => {});"],
	["eslint(no-fallthrough)", "export function f(x: number) { switch(x) { case 0: x++; case 1: return x; } }"],
	["eslint(no-self-compare)", "export const same = (x: number) => x === x;"],
	["eslint(no-unused-vars)", "export function f(first: number, last: number) { return last; }"],
	["eslint(prefer-template)", 'export const greet = (x: string) => "hi " + x;'],
	["typescript(consistent-type-exports)", "interface T { id: number; } export { T };"],
	["typescript(ban-ts-comment)", "// @ts-ignore\nexport const n = 1;"],
	["typescript(ban-ts-comment)", "// @ts-expect-error: hidden\nexport const n = 1;"],
	["oxc(no-accumulating-spread)", "export const slow = [1].reduce((a, b) => [...a, b], []);"],
	["eslint(no-debugger)", "debugger;"],
	["eslint(no-dupe-keys)", "export const duplicate = { a: 1, a: 2 };"],
	["eslint(no-global-assign)", "window = {};"],
	["import(namespace)", 'import * as mod from "./allowed.js"; export const x = mod["path"];'],
	["eslint(sort-imports)", 'import { sep, join } from "path"; export const x = join("a", sep);'],
	// Check individual native syntax selectors by message, not just the shared rule id.
	["Annotate uninitialized", "export let value;"],
	["Use Array.isArray", "export const test = (x: unknown) => x instanceof Array;"],
	["Do not assign", "export function f(x: number) { return x = 2; }"],
	["Avoid this and super", "export class A { static f() { return this; } }"],
	["Only label loops", "label: { break label; }"],
	["Use simple decimal", "export const obj = { 0x1: 1 };"],
	["Remove redundant trailing", "for (const v of [1]) { console.log(v); continue; }"],
	["Remove redundant trailing", "for (const v of [1]) { if (v) { continue; } }"],
	["Avoid empty negated", "export const re = /[^]/;"],
	["Use export type", "interface Label {} export { type Label };"],
	["Avoid copying the accumulator", "export const items = [1].reduce((a, b) => Object.assign([], a, b), []);"],
	["Call the method on Object.prototype", 'Object.hasOwnProperty.call({}, "key");'],
	["Remove redundant String.raw", "export const s = String.raw`text`;"],
	["Use an arrow", "export const f = function () { return 1; };"],
	["Match the case", 'export const test = (s: string) => s.toLowerCase() === "YES";'],
	["Do not return a value", "export function f(): void { return undefined; }"],
	["Use flat()", "export const ids = [[1]].flatMap(x => x);"],
	["Void elements", 'React.createElement("img", {}, "child");'],
	["ES modules already", '"use strict"; export const n = 0;'],
];

try {
	for (const file of ["package.json", ".oxlintrc.json", ".oxfmtrc.json"]) {
		copyFileSync(file, join(root, file));
	}
	write("tsconfig.json", JSON.stringify({ compilerOptions: { strict: true, types: [], target: "ES2022" } }));
	// All four explicit exceptions, plus the original scope and exclusions.
	write(
		"src/nested/allowed.ts",
		`import { join } from "path";

export interface Marker {}
export const control = /\\x01/;
export const read = (record: Record<string, string>) => record["key"];
export const mapped = [{ n: 1 }].flatMap(({ n }) => n);
export const check = (s: string) => s.toUpperCase() === "YES";
export const path = join("a", "b");`,
	);
	for (const excluded of ["src/dist/bad.ts", "test/node_modules/lib/bad.ts", "src/other.js", "outside.ts"]) {
		write(excluded, "debugger");
	}
	write("test/nested/example.ts", "export const empty = (x: unknown) => x == null;");
	write("vitest.config.ts", "export default {};");
	run("lint", 0);

	write(
		"vitest.config.ts",
		'import { join } from "path";\nimport { tmpdir } from "os";\nexport function build(){return join(tmpdir(),"a");}',
	);
	assert.match(run("lint", 1), /vitest\.config\.ts/);
	run("lint:fix", 0);
	assert.equal(
		readFileSync(join(root, "vitest.config.ts"), "utf8"),
		'import { tmpdir } from "os";\nimport { join } from "path";\nexport function build() {\n\treturn join(tmpdir(), "a");\n}\n',
	);
	run("lint", 0);

	write("vitest.config.ts", "export const invalid = ;");
	run("lint:fix", 1);
	assert.equal(readFileSync(join(root, "vitest.config.ts"), "utf8"), "export const invalid = ;\n");

	const cases = violations.map(([diagnostic, source], index) => {
		const file = `src/nested/bad-${index}.ts`;
		write(file, source);
		return { file, diagnostic };
	});
	for (const file of ["test/nested/example.ts", "vitest.config.ts"]) {
		write(file, "debugger;");
		cases.push({ file, diagnostic: "eslint(no-debugger)" });
	}
	const lines = run("lint", 1).split("\n");
	for (const { file, diagnostic } of cases) {
		assert.ok(
			lines.some((line) => line.includes(`${file}:`) && line.includes(diagnostic)),
			`${file}: missing ${diagnostic}`,
		);
	}
	console.log(`Lint policy: ${cases.length} negative cases, exceptions, scope and format/fix passed.`);
} finally {
	rmSync(root, { recursive: true, force: true });
}
