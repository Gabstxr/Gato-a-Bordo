#!/usr/bin/env node
// PostToolUse (Edit|Write|MultiEdit): formata o arquivo editado com o Prettier local.
// - Só age se o package.json tiver o script "format" E o Prettier estiver instalado em node_modules.
// - Formata apenas o arquivo editado (rápido) e nunca bloqueia: falhas viram aviso.
// - Marca a sessão como "com código alterado" para o quality-gate (Stop) saber se precisa rodar.
// Não chama ferramentas do Claude, portanto não gera loop.
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, extname, resolve } from "node:path";
import { tmpdir } from "node:os";

const CODE_EXT = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".css", ".json", ".md", ".sql", ".html"]);

let input = {};
try { input = JSON.parse(readFileSync(0, "utf8") || "{}"); } catch { process.exit(0); }

const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const filePath = input.tool_input?.file_path;
if (!filePath) process.exit(0);

const abs = resolve(projectDir, filePath);
const ext = extname(abs).toLowerCase();
if (!CODE_EXT.has(ext) || abs.includes("node_modules")) process.exit(0);

// Marca alteração de código para o quality-gate (ignora docs).
if (ext !== ".md" && input.session_id) {
  try { writeFileSync(join(tmpdir(), `claude-tripbook-${input.session_id}.dirty`), "1"); } catch {}
}

const pkgPath = join(projectDir, "package.json");
if (!existsSync(pkgPath)) process.exit(0);
let pkg;
try { pkg = JSON.parse(readFileSync(pkgPath, "utf8")); } catch { process.exit(0); }
if (!pkg.scripts?.format) process.exit(0);
if (ext === ".sql") process.exit(0); // Prettier não formata SQL sem plugin

const bin = join(projectDir, "node_modules", ".bin", process.platform === "win32" ? "prettier.cmd" : "prettier");
if (!existsSync(bin)) process.exit(0);

const r = spawnSync(bin, ["--write", "--ignore-unknown", abs], { cwd: projectDir, encoding: "utf8", shell: process.platform === "win32", timeout: 30000 });
if (r.status !== 0) {
  process.stderr.write(`[format-file] Prettier não conseguiu formatar ${filePath}: ${(r.stderr || "").slice(0, 500)}\n`);
}
process.exit(0);
