<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ArrowLeft, ArrowRight, Eye, EyeOff, ShieldCheck, CheckCircle2, KeyRound, MessageCircle } from 'lucide-vue-next'
import { auth } from '../api/endpoints'
import { ApiError } from '../api/client'
import { refreshSession } from '../session'

const router = useRouter()
const route = useRoute()

const email = ref('')
const password = ref('')
const totp = ref('')
const showPassword = ref(false)
const loading = ref(false)
const error = ref('')
const needsTotp = ref(false)
const totpInput = ref<HTMLInputElement | null>(null)

// WhatsApp number is the normal way in, for every role. Email and password
// stays as a fallback for the administrator and for when WhatsApp is down.
const method = ref<'phone' | 'password'>('phone')
const phone = ref('')
const code = ref('')
const codeSent = ref(false)
const codeInput = ref<HTMLInputElement | null>(null)
const phoneDigits = computed(() => phone.value.replace(/\D/g, '').slice(-10))
const canSendCode = computed(() => /^[6-9]\d{9}$/.test(phoneDigits.value) && !loading.value)

const recoveryMode = ref(false)
const recoverySent = ref(false)
const recoveryEmail = ref('')

const canSubmit = computed(() => email.value.trim() !== '' && password.value !== '' && !loading.value)

async function finishSignIn() {
  await refreshSession()
  const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/app'
  await router.replace(redirect)
}

async function sendCode() {
  error.value = ''
  loading.value = true
  try {
    await auth.otpRequest(phoneDigits.value)
    codeSent.value = true
    code.value = ''
    await nextTick()
    codeInput.value?.focus()
  } catch (caught) {
    error.value = caught instanceof ApiError ? caught.message : 'Could not send the code. Please try again.'
    if (caught instanceof ApiError && caught.code === 'whatsapp_off') method.value = 'password'
  } finally {
    loading.value = false
  }
}

async function verifyCode() {
  error.value = ''
  loading.value = true
  try {
    await auth.otpVerify(phoneDigits.value, code.value.trim(), needsTotp.value ? totp.value.trim() : undefined)
    await finishSignIn()
  } catch (caught) {
    if (caught instanceof ApiError && caught.code === 'mfa_required') {
      if (!needsTotp.value) {
        needsTotp.value = true
        await nextTick()
        totpInput.value?.focus()
      } else {
        error.value = 'That code was not accepted. Try the next one from your app.'
        totp.value = ''
      }
      return
    }
    error.value = caught instanceof ApiError ? caught.message : 'Something went wrong. Please try again.'
    code.value = ''
  } finally {
    loading.value = false
  }
}

function submitSecondFactor() {
  return method.value === 'phone' ? verifyCode() : submit()
}

async function submit() {
  error.value = ''
  loading.value = true

  try {
    await auth.login(email.value.trim(), password.value, needsTotp.value ? totp.value.trim() : undefined)
    await finishSignIn()
  } catch (caught) {
    if (!(caught instanceof ApiError)) {
      error.value = 'Something went wrong. Please try again.'
      return
    }

    if (caught.code === 'mfa_required') {
      // Second factor needed. The password was already accepted, so keep it
      // and just ask for the code.
      if (!needsTotp.value) {
        needsTotp.value = true
        error.value = ''
        await nextTick()
        totpInput.value?.focus()
      } else {
        error.value = 'That code was not accepted. Try the next one from your app.'
        totp.value = ''
      }
      return
    }

    error.value = caught.message
    if (caught.code !== 'account_locked') password.value = ''
  } finally {
    loading.value = false
  }
}

async function sendRecovery() {
  error.value = ''
  loading.value = true
  try {
    await auth.forgotPassword(recoveryEmail.value.trim() || email.value.trim())
    recoverySent.value = true
  } catch (caught) {
    error.value = caught instanceof ApiError ? caught.message : 'Could not send the reset link.'
  } finally {
    loading.value = false
  }
}

function startOver() {
  needsTotp.value = false
  totp.value = ''
  code.value = ''
  codeSent.value = false
  error.value = ''
}

function switchMethod(to: 'phone' | 'password') {
  startOver()
  method.value = to
}
</script>

<template>
  <div class="login-page">
    <div class="login-visual">
      <button class="back-home" @click="router.push('/')"><ArrowLeft :size="17" /> Back to website</button>
      <div class="login-quote">
        <div class="quote-brand"><span>E</span> EduNova</div>
        <h1>School feels simpler<br>when everything connects.</h1>
        <p>One secure home for learning, communication and operations.</p>
      </div>
      <div class="visual-orb one"></div>
      <div class="visual-orb two"></div>
    </div>

    <main class="login-form-wrap">
      <div class="login-form">
        <div class="mobile-login-brand"><span>E</span><strong>EduNova</strong></div>

        <!-- Password reset request -->
        <template v-if="recoveryMode">
          <p class="login-kicker">ACCOUNT RECOVERY</p>
          <h2>Reset your password</h2>
          <p class="login-sub">We’ll email you a link to set a new password.</p>

          <div v-if="recoverySent" class="recovery-message">
            <CheckCircle2 :size="15" />
            If that address has an account, a reset link is on its way.
          </div>

          <form v-else @submit.prevent="sendRecovery">
            <label>
              Email address
              <div class="field">
                <input v-model="recoveryEmail" type="email" required autocomplete="email" :placeholder="email || 'you@school.edu'" />
              </div>
            </label>
            <div v-if="error" class="login-error">{{ error }}</div>
            <button class="login-submit" :disabled="loading">
              <span v-if="loading" class="spinner"></span>
              <template v-else>Send reset link <ArrowRight :size="17" /></template>
            </button>
          </form>

          <button class="link-button" @click="recoveryMode = false; recoverySent = false; error = ''">
            Back to sign in
          </button>
        </template>

        <!-- Second factor -->
        <template v-else-if="needsTotp">
          <p class="login-kicker">TWO-FACTOR AUTHENTICATION</p>
          <h2>Enter your code</h2>
          <p class="login-sub">Open your authenticator app and enter the 6-digit code. You can also use a recovery code.</p>

          <form @submit.prevent="submitSecondFactor">
            <label>
              Authentication code
              <div class="field">
                <input
                  ref="totpInput"
                  v-model="totp"
                  inputmode="numeric"
                  autocomplete="one-time-code"
                  placeholder="123456"
                  required
                  @input="error = ''"
                />
                <KeyRound :size="17" />
              </div>
            </label>
            <div v-if="error" class="login-error">{{ error }}</div>
            <button class="login-submit" :disabled="loading || !totp">
              <span v-if="loading" class="spinner"></span>
              <template v-else>Verify <ArrowRight :size="17" /></template>
            </button>
          </form>

          <button class="link-button" @click="startOver">Use a different account</button>
        </template>

        <!-- WhatsApp number -->
        <template v-else-if="method === 'phone'">
          <p class="login-kicker">WELCOME BACK</p>
          <h2>Sign in with WhatsApp</h2>
          <p class="login-sub" v-if="!codeSent">Use the mobile number your school has for you. We’ll send a 6-digit code on WhatsApp. No password needed.</p>
          <p class="login-sub" v-else>Enter the code sent on WhatsApp to +91 {{ phoneDigits.slice(0, 5) }} {{ phoneDigits.slice(5) }}.</p>

          <form v-if="!codeSent" @submit.prevent="sendCode">
            <label>
              Mobile number
              <div class="field">
                <span class="prefix">+91</span>
                <input
v-model="phone" type="tel" inputmode="numeric" required autocomplete="tel-national"
                       placeholder="98765 43210" maxlength="14" @input="error = ''" />
              </div>
            </label>
            <div v-if="error" class="login-error">{{ error }}</div>
            <button class="login-submit" :disabled="!canSendCode">
              <span v-if="loading" class="spinner"></span>
              <template v-else><MessageCircle :size="17" /> Send code on WhatsApp</template>
            </button>
          </form>

          <form v-else @submit.prevent="verifyCode">
            <label>
              6-digit code
              <div class="field">
                <input
ref="codeInput" v-model="code" inputmode="numeric" autocomplete="one-time-code"
                       maxlength="6" placeholder="123456" required @input="error = ''" />
                <KeyRound :size="17" />
              </div>
            </label>
            <div v-if="error" class="login-error">{{ error }}</div>
            <button class="login-submit" :disabled="loading || !/^\d{6}$/.test(code)">
              <span v-if="loading" class="spinner"></span>
              <template v-else>Sign in <ArrowRight :size="17" /></template>
            </button>
            <div class="form-row">
              <a href="#" @click.prevent="startOver">Change number</a>
              <a href="#" @click.prevent="sendCode">Send a new code</a>
            </div>
          </form>

          <button class="link-button" @click="switchMethod('password')">Use email and password instead</button>
        </template>

        <!-- Password -->
        <template v-else>
          <p class="login-kicker">WELCOME BACK</p>
          <h2>Sign in to your workspace</h2>
          <p class="login-sub">For administrators, or when WhatsApp is unavailable.</p>

          <form @submit.prevent="submit">
            <label>
              Email address
              <div class="field">
                <input v-model="email" type="email" required autocomplete="username" placeholder="you@school.edu" @input="error = ''" />
              </div>
            </label>

            <label>
              Password
              <div class="field">
                <input
                  v-model="password"
                  :type="showPassword ? 'text' : 'password'"
                  required
                  autocomplete="current-password"
                  @input="error = ''"
                />
                <button type="button" :aria-label="showPassword ? 'Hide password' : 'Show password'" @click="showPassword = !showPassword">
                  <EyeOff v-if="showPassword" :size="17" />
                  <Eye v-else :size="17" />
                </button>
              </div>
            </label>

            <div class="form-row">
              <span></span>
              <a href="#" @click.prevent="recoveryMode = true; recoveryEmail = email; error = ''">Forgot password?</a>
            </div>

            <div v-if="error" class="login-error">{{ error }}</div>

            <button class="login-submit" :disabled="!canSubmit">
              <span v-if="loading" class="spinner"></span>
              <template v-else>Sign in <ArrowRight :size="17" /></template>
            </button>
          </form>

          <button class="link-button" @click="switchMethod('phone')">Sign in with WhatsApp instead</button>

          <div class="demo-note">
            <ShieldCheck :size="18" />
            <span>
              <strong>No shared accounts</strong>
              <small>Every person signs in as themselves — that is what makes the audit trail meaningful.</small>
            </span>
          </div>
        </template>
      </div>
    </main>
  </div>
</template>

<style scoped>
.link-button {
  margin-top: 18px;
  background: none;
  border: none;
  padding: 0;
  color: var(--brand, #5b4df7);
  font: inherit;
  font-size: 0.88rem;
  cursor: pointer;
}
.link-button:hover { text-decoration: underline; }
.form-row span { flex: 1; }
.form-row { justify-content: space-between; }
.prefix { padding-left: 14px; color: var(--muted, #6b7280); font-weight: 600; }
</style>
