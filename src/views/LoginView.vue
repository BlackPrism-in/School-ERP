<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ArrowLeft, ArrowRight, Eye, EyeOff, ShieldCheck, CheckCircle2, KeyRound, MessageCircle } from 'lucide-vue-next'
import { auth } from '../api/endpoints'
import { ApiError } from '../api/client'
import { refreshSession } from '../session'
import CodeInput from '../components/CodeInput.vue'

const router = useRouter()
const route = useRoute()

const email = ref('')
const password = ref('')
const totp = ref('')
const showPassword = ref(false)
const loading = ref(false)
const error = ref('')
const needsTotp = ref(false)
const totpInput = ref<InstanceType<typeof CodeInput> | null>(null)
// Recovery codes have letters, so they need an ordinary box and keyboard.
const useRecoveryCode = ref(false)

// WhatsApp number is the normal way in, for every role. Email and password
// stays as a fallback for the administrator and for when WhatsApp is down.
const method = ref<'phone' | 'password'>('phone')
const phone = ref('')
const code = ref('')
const codeSent = ref(false)
const codeInput = ref<InstanceType<typeof CodeInput> | null>(null)
/** Ten digits, whether typed plainly or pasted as +91 98765 43210 or 098765 43210. */
const phoneDigits = computed(() => phone.value.replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, ''))
const canSendCode = computed(() => /^[6-9]\d{9}$/.test(phoneDigits.value) && !loading.value)

// The server allows a new code after 30 seconds.
const RESEND_SECONDS = 30
const resendIn = ref(0)
let resendTimer: number | undefined

function startResendCountdown() {
  const until = Date.now() + RESEND_SECONDS * 1000
  window.clearInterval(resendTimer)
  resendIn.value = RESEND_SECONDS
  resendTimer = window.setInterval(() => {
    resendIn.value = Math.max(0, Math.ceil((until - Date.now()) / 1000))
    if (resendIn.value === 0) window.clearInterval(resendTimer)
  }, 500)
}
onUnmounted(() => window.clearInterval(resendTimer))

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
  if (loading.value) return
  error.value = ''
  loading.value = true
  try {
    await auth.otpRequest(phoneDigits.value)
    codeSent.value = true
    code.value = ''
    startResendCountdown()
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
  if (loading.value) return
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
        error.value = totpRejected()
        totp.value = ''
      }
      return
    }
    error.value = caught instanceof ApiError ? caught.message : 'Something went wrong. Please try again.'
    // The WhatsApp code can run out while the app code is being typed.
    needsTotp.value = false
    totp.value = ''
    code.value = ''
    await nextTick()
    codeInput.value?.focus()
  } finally {
    loading.value = false
  }
}

function totpRejected() {
  return useRecoveryCode.value
    ? 'That recovery code was not accepted. Each one works only once.'
    : 'That code was not accepted. Try the next one from your app.'
}

function toggleRecoveryCode() {
  useRecoveryCode.value = !useRecoveryCode.value
  totp.value = ''
  error.value = ''
}

function submitSecondFactor() {
  return method.value === 'phone' ? verifyCode() : submit()
}

async function submit() {
  if (loading.value) return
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
        error.value = totpRejected()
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
  useRecoveryCode.value = false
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
            <div v-if="error" class="login-error" role="alert">{{ error }}</div>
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
          <h2>{{ useRecoveryCode ? 'Enter a recovery code' : 'Enter your app code' }}</h2>
          <p v-if="useRecoveryCode" class="login-sub">Use one of the codes you saved when you turned on two-factor. Each works once.</p>
          <p v-else class="login-sub">Open your authenticator app and enter the 6-digit code for EduNova.</p>

          <form @submit.prevent="submitSecondFactor">
            <label v-if="useRecoveryCode">
              Recovery code
              <div class="field">
                <input v-model="totp" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD-2345-EFGH-6789" required @input="error = ''" />
                <KeyRound :size="17" />
              </div>
            </label>
            <CodeInput
              v-else ref="totpInput" v-model="totp" label="Authentication code"
              :busy="loading" :invalid="!!error && !totp" @complete="submitSecondFactor" @update:model-value="error = ''"
            />
            <div v-if="error" class="login-error" role="alert">{{ error }}</div>
            <button class="login-submit" :disabled="loading || (useRecoveryCode ? !totp.trim() : totp.length < 6)">
              <span v-if="loading" class="spinner"></span>
              <template v-else>Verify <ArrowRight :size="17" /></template>
            </button>
          </form>

          <div class="code-actions">
            <button type="button" class="link-button" @click="toggleRecoveryCode">{{ useRecoveryCode ? 'Use my authenticator app' : 'Use a recovery code' }}</button>
            <button type="button" class="link-button" @click="startOver">Use a different account</button>
          </div>
        </template>

        <!-- WhatsApp number -->
        <template v-else-if="method === 'phone'">
          <template v-if="!codeSent">
            <h2>Sign in with WhatsApp</h2>
            <p class="login-sub">Use the mobile number your school has for you. We’ll send a 6-digit code on WhatsApp. No password needed.</p>
          </template>
          <template v-else>
            <h2>Enter the 6-digit code</h2>
            <p class="login-sub" role="status">
              If the school has <strong>+91 {{ phoneDigits.slice(0, 5) }} {{ phoneDigits.slice(5) }}</strong>, a code is on its way on WhatsApp.
              <button type="button" class="link-button inline" @click="startOver">Change number</button>
            </p>
          </template>

          <form v-if="!codeSent" @submit.prevent="sendCode">
            <label>
              Mobile number
              <div class="field">
                <span class="prefix">+91</span>
                <input
v-model="phone" type="tel" inputmode="numeric" required autocomplete="tel-national"
                       placeholder="98765 43210" maxlength="20" @input="error = ''" />
              </div>
            </label>
            <div v-if="error" class="login-error" role="alert">{{ error }}</div>
            <button class="login-submit" :disabled="!canSendCode">
              <span v-if="loading" class="spinner"></span>
              <template v-else><MessageCircle :size="17" /> Send code on WhatsApp</template>
            </button>
          </form>

          <form v-else @submit.prevent="verifyCode">
            <CodeInput
              ref="codeInput" v-model="code" label="6-digit code"
              :busy="loading" :invalid="!!error && !code" @complete="verifyCode" @update:model-value="error = ''"
            />
            <div v-if="error" class="login-error" role="alert">{{ error }}</div>
            <button class="login-submit" :disabled="loading || code.length < 6">
              <span v-if="loading" class="spinner"></span>
              <template v-else>Sign in <ArrowRight :size="17" /></template>
            </button>
            <p class="resend">
              <span>Didn’t get it?</span>
              <span v-if="resendIn">Send a new code in {{ resendIn }}s</span>
              <button v-else type="button" class="link-button inline" :disabled="loading" @click="sendCode">Send a new code</button>
            </p>
          </form>

          <button class="link-button" @click="switchMethod('password')">Use email and password instead</button>
        </template>

        <!-- Password -->
        <template v-else>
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

            <div v-if="error" class="login-error" role="alert">{{ error }}</div>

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
.link-button.inline { margin: 0; font-weight: 600; text-decoration: underline; }
.code-actions { display: flex; flex-wrap: wrap; justify-content: space-between; column-gap: 20px; }
.resend { display: flex; gap: 6px; margin: 18px 0 0; font-size: 14px; color: #5f6275; }
.form-row span { flex: 1; }
.form-row { justify-content: space-between; }
.prefix { margin-right: 10px; padding-right: 10px; border-right: 1px solid #dedfe7; color: #44475b; font-size: 16px; font-weight: 600; }
</style>
