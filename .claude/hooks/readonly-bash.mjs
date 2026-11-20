#!/usr/bin/env node
// PreToolUse (Bash) do agente code-reviewer: permite apenas comandos git de leitura.
// Qualquer outro comando é bloqueado (exit 2) e o motivo volta para o agente.
import { readFileSync } from "node:fs";

let input = {};
try { input = JSON.parse(readFileSync(0, "utf8") || "{}"); } catch {
  process.stderr.write("[readonly-bash] Entrada inválida; comando bloqueado.\n");
  process.exit(2);
}

const cmd = String(input.tool_input?.command || "").trim();
const ALLOWED = /^git\s+(diff|log|show|status|blame|ls-files|rev-parse|merge-base)(\s|$)/;
// Bloqueia encadeamento, redirecionamento, substituição de comando e flags de escrita.
const FORBIDDEN = /[;&|<>`\n\r]|\$\(|--output\b|(^|\s)-o\s|--ext-diff\b|-c\s/;

if (!ALLOWED.test(cmd) || FORBIDDEN.test(cmd)) {
  process.stderr.write(
    `[readonly-bash] Bloqueado: o code-reviewer é somente leitura. Permitidos: git diff|log|show|status|blame|ls-files|rev-parse|merge-base, sem encadeamento ou redirecionamento. Comando recebido: ${cmd.slice(0, 200)}\n`
  );
  process.exit(2);
}
process.exit(0);
