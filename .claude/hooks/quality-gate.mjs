#!/usr/bin/env node
// Stop: antes de o Claude encerrar o turno, roda "lint" e "typecheck" (só se existirem no package.json)
// e só se algum arquivo de código foi editado nesta sessão (marcador criado pelo format-file.mjs).
// Se falhar, sai com código 2: o Claude recebe os erros e continua para corrigi-los.
// Proteção contra loop: se o Stop já foi bloqueado uma vez (stop_hook_active), não roda de novo.
// Testes NÃO rodam aqui (podem ser lentos ou abrir em modo watch); ficam nas skills e no CLAUDE.md.
import { readFileSync, existsSync, unlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";

let input = {};
try { input = JSON.parse(readFileSync(0, "utf8") || "{}"); } catch { process.exit(0); }
if (input.stop_hook_active) process.exit(0);

const marker = join(tmpdir(), `claude-tripbook-${input.session_id}.dirty`);
if (!input.session_id || !existsSync(marker)) process.exit(0);
try { unlinkSync(marker); } catch {}

const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const pkgPath = join(projectDir, "package.json");
if (!existsSync(pkgPath) || !existsSync(join(projectDir, "node_modules"))) process.exit(0);
let pkg;
try { pkg = JSON.parse(readFileSync(pkgPath, "utf8")); } catch { process.exit(0); }

const failures = [];
for (const script of ["lint", "typecheck"]) {
  if (!pkg.scripts?.[script]) continue;
  const r = spawnSync("npm", ["run", script, "--silent"], { cwd: projectDir, encoding: "utf8", shell: true, timeout: 180000 });
  if (r.status !== 0) {
    const out = `${r.stdout || ""}${r.stderr || ""}`.trim();
    failures.push(`### npm run ${script} (exit ${r.status})\n${out.slice(-3000)}`);
  }
}

if (failures.length) {
  process.stderr.write(
    "[quality-gate] Verificações falharam após as edições desta sessão. Corrija os erros abaixo (sem desabilitar regras, sem @ts-ignore) ou explique ao usuário por que não foram corrigidos.\n\n" +
      failures.join("\n\n") + "\n"
  );
  process.exit(2);
}
process.exit(0);
