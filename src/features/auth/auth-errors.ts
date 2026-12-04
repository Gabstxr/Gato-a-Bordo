/** Formato mínimo de um erro do Supabase Auth (`AuthError`). */
export interface AuthErrorLike {
  code?: string | undefined
  message?: string | undefined
}

export const GENERIC_AUTH_ERROR = 'Não deu certo agora. Confira sua internet e tente de novo.'

const BY_CODE: Record<string, string> = {
  invalid_credentials: 'E-mail ou senha incorretos.',
  email_not_confirmed: 'Seu e-mail ainda não foi confirmado. Confira sua caixa de entrada.',
  user_already_exists: 'Já existe uma conta com este e-mail. Tente entrar.',
  email_exists: 'Já existe uma conta com este e-mail. Tente entrar.',
  weak_password: 'Escolha uma senha mais forte, com letras e números.',
  over_request_rate_limit: 'Muitas tentativas seguidas. Aguarde um pouco e tente de novo.',
  over_email_send_rate_limit: 'Muitas tentativas seguidas. Aguarde um pouco e tente de novo.',
  signup_disabled: 'O cadastro de novas contas está desativado no momento.',
  same_password: 'A senha nova precisa ser diferente da atual.',
  reauthentication_needed: 'Por segurança, saia e entre de novo antes de trocar a senha.',
  session_not_found: 'Sua sessão terminou. Entre de novo para continuar.',
}

/** Mensagens antigas do Auth que chegam sem `code`. */
const BY_MESSAGE: ReadonlyArray<[RegExp, string]> = [
  [/invalid login credentials/i, 'E-mail ou senha incorretos.'],
  [/email not confirmed/i, 'Seu e-mail ainda não foi confirmado. Confira sua caixa de entrada.'],
  [
    /already (been )?registered|already exists/i,
    'Já existe uma conta com este e-mail. Tente entrar.',
  ],
]

/**
 * Traduz um erro do Supabase Auth para pt-BR. Casos não mapeados viram uma mensagem genérica:
 * detalhes técnicos nunca chegam à tela.
 */
export function translateAuthError(error: AuthErrorLike): string {
  if (error.code) {
    const byCode = BY_CODE[error.code]
    if (byCode) return byCode
  }
  const message = error.message ?? ''
  for (const [pattern, translated] of BY_MESSAGE) {
    if (pattern.test(message)) return translated
  }
  return GENERIC_AUTH_ERROR
}

/** Erro da volta de um login externo (Google) ou de um link do e-mail. */
export interface CallbackErrorLike extends AuthErrorLike {
  /** `error` e `error_code` que o Supabase devolve na URL (`AuthImplicitGrantRedirectError`). */
  details?: { error?: string | undefined; code?: string | undefined } | null | undefined
}

export const GENERIC_CALLBACK_ERROR = 'Não deu para concluir a entrada. Tente de novo.'

const CALLBACK_EXPIRED = 'A entrada demorou demais e expirou. Tente de novo.'
const PROVIDER_OFF = 'A entrada com o Google não está disponível agora. Use e-mail e senha.'

const CALLBACK_BY_CODE: Record<string, string> = {
  access_denied: 'Você cancelou a entrada com o Google.',
  bad_oauth_state: CALLBACK_EXPIRED,
  bad_oauth_callback: CALLBACK_EXPIRED,
  flow_state_expired: CALLBACK_EXPIRED,
  flow_state_not_found: CALLBACK_EXPIRED,
  bad_code_verifier: CALLBACK_EXPIRED,
  otp_expired: 'Este link expirou ou já foi usado. Entre com seu e-mail e senha.',
  provider_disabled: PROVIDER_OFF,
  oauth_provider_not_supported: PROVIDER_OFF,
  user_banned: 'Esta conta está bloqueada.',
}

/**
 * Traduz o erro da volta do Google (ou de um link do e-mail) para pt-BR. Procura o código em
 * `details` (vindo da URL) e no próprio erro; sem tradução, mensagem genérica.
 */
export function translateCallbackError(error: CallbackErrorLike): string {
  const codes = [error.details?.code, error.details?.error, error.code]
  for (const code of codes) {
    if (!code) continue
    const translated = CALLBACK_BY_CODE[code] ?? BY_CODE[code]
    if (translated) return translated
  }
  return GENERIC_CALLBACK_ERROR
}
