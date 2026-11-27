/**
 * Ponto único para registrar erros que a interface trata sem quebrar (falha de rede, recusa
 * do servidor). Em desenvolvimento escreve no console; em produção não faz nada por enquanto.
 *
 * Nunca passe tokens, sessão, e-mail ou outros dados pessoais em `context`: use só rótulos
 * fixos (ex.: 'trips:fetch') e ids técnicos.
 *
 * TODO: enviar para a ferramenta de telemetria quando houver uma.
 */
export function reportError(error: unknown, context: string): void {
  if (import.meta.env.DEV) {
    console.error(`[Gato a Bordo] ${context}`, error)
  }
}
