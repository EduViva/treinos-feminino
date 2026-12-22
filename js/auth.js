// Autenticação (Supabase Auth): e-mail + senha, confirmação/recuperação por link OU por código de 6 dígitos
// (o código funciona no app instalado do iPhone, onde o link abriria em outro navegador).
//
// A sessão fica no localStorage do navegador (chave "treinos-auth"). Para o app abrir OFFLINE sem esperar a
// rede, `cachedIdentity()` lê o usuário dessa sessão guardada; a renovação do token acontece em segundo plano.
import { createClient } from './vendor/supabase.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const STORAGE_KEY = 'treinos-auth';

// Recuperação de senha pelo link do e-mail. O link volta para o app com ?code=… e já cria a sessão, então é preciso
// lembrar que falta a nova senha: 'asked:<ms>' = pediu o e-mail; 'open' = abriu o link e ainda não escolheu a senha.
const RECOVERY_KEY = 'treinos-recovery';
const getMark = () => { try { return localStorage.getItem(RECOVERY_KEY) || ''; } catch { return ''; } };
const setMark = (v) => { try { if (v) localStorage.setItem(RECOVERY_KEY, v); else localStorage.removeItem(RECOVERY_KEY); } catch { /* sem armazenamento */ } };
// Lido antes de createClient, que consome e limpa a URL.
const back = new URLSearchParams(location.search), backHash = new URLSearchParams(location.hash.replace(/^#/, ''));
export const cameFromLink = back.has('code') || back.has('error_code') || backHash.has('error_code') || back.has('error');
// A volta do login do Google usa o mesmo ?code=, mas não é link de e-mail.
const OAUTH_KEY = 'treinos-oauth';
export const cameFromGoogle = (() => { try { const v = sessionStorage.getItem(OAUTH_KEY); sessionStorage.removeItem(OAUTH_KEY); return cameFromLink && !!v; } catch { return false; } })();
if (back.has('code') && !cameFromGoogle && Date.now() - Number(getMark().split(':')[1] || 0) < 86400000) setMark('open');
export const recoveryPending = () => getMark() === 'open';
export const clearRecovery = () => setMark('');
let resettingByCode = false;
export const isResettingByCode = () => resettingByCode;

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { storageKey: STORAGE_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
});

const redirectUrl = () => location.origin + location.pathname;

// Usuário da sessão guardada (sem rede). Retorna null se não houver sessão.
export function cachedIdentity() {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (s?.user?.id) return { id: s.user.id, email: s.user.email || '' };
  } catch { /* sem sessão */ }
  return null;
}

export async function signUp({ email, password, name }) {
  const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { name: (name || '').trim() }, emailRedirectTo: redirectUrl() } });
  if (error) throw error;
  // Com confirmação de e-mail ligada, `session` vem nula e o usuário precisa confirmar antes de entrar.
  return { session: data.session, user: data.user, needsConfirmation: !data.session };
}
export async function signIn({ email, password }) {
  clearRecovery(); // lembrou da senha: não precisa mais trocar
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.session;
}
// O botão do Google só aparece se o provedor estiver ligado no Supabase (Authentication → Sign In / Providers).
let google = null;
export function googleEnabled() {
  google ||= fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } })
    .then((r) => (r.ok ? r.json() : null)).then((s) => !!s?.external?.google).catch(() => { google = null; return false; });
  return google;
}
export async function signInWithGoogle() {
  clearRecovery();
  try { sessionStorage.setItem(OAUTH_KEY, '1'); } catch { /* sem armazenamento */ }
  const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirectUrl(), queryParams: { prompt: 'select_account' } } });
  if (error) throw error;
}
export async function signOut() { clearRecovery(); await supabase.auth.signOut({ scope: 'local' }).catch(() => {}); }
export async function resendConfirmation(email) {
  const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: redirectUrl() } });
  if (error) throw error;
}
export async function requestPasswordReset(email) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirectUrl() });
  if (error) throw error;
  setMark(`asked:${Date.now()}`);
}
// type: 'signup' (confirmar cadastro) | 'recovery' (recuperar senha)
export async function verifyCode({ email, token, type }) {
  const { data, error } = await supabase.auth.verifyOtp({ email, token: String(token).trim(), type });
  if (error) throw error;
  return data.session;
}
export async function updatePassword(password) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
  clearRecovery();
}
// Código do e-mail + nova senha num passo só.
export async function resetByCode({ email, token, password }) {
  resettingByCode = true;
  try { await verifyCode({ email, token, type: 'recovery' }); await updatePassword(password); } finally { resettingByCode = false; }
}
export async function currentSession() { const { data } = await supabase.auth.getSession(); return data.session; }
export const onAuthChange = (fn) => supabase.auth.onAuthStateChange(fn).data.subscription;

// Mensagens em português, sem jargão.
export function friendlyAuthError(e) {
  const m = String(e?.message || e || '');
  const code = e?.code || e?.error_code || '';
  // o servidor respondeu, mas falhou: não é a internet da pessoa
  if (/error sending .*(email|mail)/i.test(m)) return 'O servidor não conseguiu enviar o e-mail. Confira a configuração de envio (SMTP) no Supabase.';
  if (e?.status >= 500) return 'O servidor demorou ou falhou ao responder. Sua internet está funcionando; tente de novo em alguns minutos.';
  if (/failed to fetch|network|load failed|fetch failed/i.test(m) || e?.name === 'AuthRetryableFetchError') {
    return globalThis.navigator?.onLine === false ? 'Sem conexão com a internet. Tente de novo quando estiver online.' : 'Não consegui falar com o servidor. Confira sua internet; se ela estiver normal, o servidor pode estar fora do ar.';
  }
  if (/invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/email not confirmed/i.test(m) || code === 'email_not_confirmed') return 'Confirme seu e-mail antes de entrar (veja a caixa de entrada e o spam).';
  if (/already registered|already been registered/i.test(m) || code === 'user_already_exists') return 'Este e-mail já tem uma conta. Toque em “Entrar”.';
  if (/password should be at least|weak.?password/i.test(m) || code === 'weak_password') return 'A senha precisa ter pelo menos 8 caracteres.';
  if (/rate limit|too many|over_email_send_rate_limit|over_request_rate_limit/i.test(m) || /rate_limit/.test(code)) return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
  if (/token has expired|otp_expired|invalid.*(token|otp)|otp.*invalid/i.test(m) || code === 'otp_expired') return 'Código inválido ou expirado. Peça um novo.';
  if (/unable to validate email|invalid.*email|email address.*invalid/i.test(m) || code === 'email_address_invalid') return 'Esse e-mail não parece válido.';
  if (/auth session missing/i.test(m) || e?.name === 'AuthSessionMissingError') return 'O link expirou. Peça um novo e-mail de recuperação.';
  if (/new password should be different/i.test(m)) return 'Escolha uma senha diferente da anterior.';
  if (/signups? not allowed|signup_disabled/i.test(m)) return 'Novos cadastros estão desativados no momento.';
  return m || 'Algo deu errado. Tente novamente.';
}
