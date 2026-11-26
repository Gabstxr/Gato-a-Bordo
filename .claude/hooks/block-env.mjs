#!/usr/bin/env node
// PreToolUse: impede que o Claude leia arquivos .env (exceto .env.example) por qualquer ferramenta.
// Complementa o "deny" do settings.json, que só cobre a ferramenta Read e nomes fixos.
// - Read: pelo caminho do arquivo.
// - Grep: pelo caminho/glob onde busca (o "pattern" é o texto procurado, não um arquivo).
// - Bash/PowerShell: pelo texto do comando, com exceções para comandos que não leem conteúdo.
// Glob só lista nomes de arquivo, então não é bloqueado.
import { readFileSync } from "node:fs";

let input = {};
try { input = JSON.parse(readFileSync(0, "utf8") || "{}"); } catch { process.exit(0); }

const tool = input.tool_name || "";
const ti = input.tool_input || {};

// ".env" (ou ".env.<algo>") como nome de arquivo; ".env.example" é liberado.
// O caractere anterior inclui separadores de caminho, aspas, "=", "<" (redirecionamento) e "(".
const ENV_RE = /(^|[\\/\s"'`=:(<*])\.env(?!\.example\b)(\.[\w.-]+)?(?=$|[\s"'`;|&)>,*\\/])/i;
// Curingas que podem casar com .env (ex.: ".en?", ".e*", ".env*").
const WILDCARD_RE = /(^|[\\/\s"'`=:(<])\.e[\w]*[?*[]/i;

// Comandos que só olham nomes ou regras do git, sem ler o conteúdo do arquivo.
const SAFE_CMD_RE = /^\s*(git\s+(check-ignore|ls-files|status)\b|git\s+add\s+\.gitignore\s*$|(ls|dir|Test-Path)\b)/i;
// Qualquer metacaractere de shell (subshell, pipe, redirecionamento, bloco) anula a exceção.
const SHELL_META_RE = /[|&`$<>(){}]/;

function isBlocked(text) {
  return ENV_RE.test(text) || WILDCARD_RE.test(text);
}

const texts = [];
if (tool === "Bash" || tool === "PowerShell") {
  const command = String(ti.command || "");
  // Comandos encadeados ou em pipe: cada parte é avaliada; a exceção só vale para a parte segura
  // e nunca quando ela tem substituição de comando, crase ou redirecionamento de entrada.
  for (const part of command.split(/&&|\|\||[;|&\n]/)) {
    if (SHELL_META_RE.test(part) || !SAFE_CMD_RE.test(part)) texts.push(part);
  }
} else if (tool === "Read") {
  if (typeof ti.file_path === "string") texts.push(ti.file_path);
} else if (tool === "Grep") {
  for (const key of ["path", "glob"]) {
    if (typeof ti[key] === "string") texts.push(ti[key]);
  }
}

if (texts.some(isBlocked)) {
  process.stderr.write(
    "[block-env] Bloqueado: arquivos .env podem conter segredos e não devem ser lidos pelo Claude. Use .env.example.\n",
  );
  process.exit(2);
}
process.exit(0);
