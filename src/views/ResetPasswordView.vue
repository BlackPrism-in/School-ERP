<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowRight, CheckCircle2, Eye, EyeOff } from 'lucide-vue-next'
import { auth } from '../api/endpoints'
import { ApiError } from '../api/client'
import { clearSession } from '../session'

const route = useRoute()
const router = useRouter()

// Taken from the link once, then dropped from the address bar so it does not
// linger in history or get copied along with the URL.
const token = typeof route.query.token === 'string' ? route.query.token : ''
if (token) void router.replace({ name: 'reset-password' })

const newPassword = ref('')
const confirmPassword = ref('')
const show = ref(false)
const loading = ref(false)
const error = ref('')
const done = ref(false)

/** Length and variety are checked here; the server also refuses common passwords. */
const checks = computed(() => [
  { label: 'At least 12 characters', ok: newPassword.value.length >= 12 },
  { label: 'Enough variety of characters', ok: new Set(newPassword.value).size >= 5 },
])
const matches = computed(() => confirmPassword.value === '' || newPassword.value === confirmPassword.value)
const canSubmit = computed(
  () => checks.value.every((c) => c.ok) && matches.value && confirmPassword.value !== '' && !loading.value,
)

async function submit() {
  error.value = ''
  loading.value = true
  try {
    await auth.resetPassword(token, newPassword.value)
    // The server ends every session of this account on a reset.
    clearSession()
    done.value = true
  } catch (caught) {
    error.value =
      caught instanceof ApiError
        ? (caught.fieldError('newPassword') ?? caught.message)
        : 'Something went wrong. Please try again.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="login-page">
    <div class="login-visual">
      <div class="login-quote">
        <div class="quote-brand"><span>E</span> EduNova</div>
        <h1>Set a password<br>only you know.</h1>
        <p>Choose something you have never used elsewhere.</p>
      </div>
      <div class="visual-orb one"></div>
      <div class="visual-orb two"></div>
    </div>

    <main class="login-form-wrap">
      <div class="login-form">
        <div class="mobile-login-brand"><span>E</span><strong>EduNova</strong></div>

        <template v-if="done">
          <h2>Password set</h2>
          <div class="recovery-message"><CheckCircle2 :size="15" /> You can now sign in with your email and new password.</div>
          <button class="login-submit" @click="router.replace({ name: 'login' })">Go to sign in <ArrowRight :size="17" /></button>
        </template>

        <template v-else-if="!token">
          <h2>This link is not complete</h2>
          <p class="login-sub">Open the link from the email again, or use “Forgot password” on the sign-in page to get a new one.</p>
          <button class="login-submit" @click="router.replace({ name: 'login' })">Go to sign in <ArrowRight :size="17" /></button>
        </template>

        <template v-else>
          <h2>Set a new password</h2>
          <form @submit.prevent="submit">
            <label>
              New password
              <div class="field">
                <input v-model="newPassword" :type="show ? 'text' : 'password'" required autocomplete="new-password" @input="error = ''" />
                <button type="button" :aria-label="show ? 'Hide password' : 'Show password'" @click="show = !show">
                  <EyeOff v-if="show" :size="17" /><Eye v-else :size="17" />
                </button>
              </div>
            </label>

            <ul class="password-checks">
              <li v-for="check in checks" :key="check.label" :class="{ ok: check.ok }"><i></i>{{ check.label }}</li>
            </ul>

            <label>
              Confirm new password
              <div class="field">
                <input v-model="confirmPassword" :type="show ? 'text' : 'password'" required autocomplete="new-password" />
              </div>
            </label>
            <p v-if="!matches" class="mismatch">Those passwords do not match.</p>
            <div v-if="error" class="login-error">{{ error }}</div>

            <button class="login-submit" :disabled="!canSubmit">
              <span v-if="loading" class="spinner"></span>
              <template v-else>Set password <ArrowRight :size="17" /></template>
            </button>
          </form>
          <p class="signout-note">Setting a new password signs you out on every device.</p>
        </template>
      </div>
    </main>
  </div>
</template>

<style scoped>
.forced-banner {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  margin: 0 0 18px;
  padding: 12px 14px;
  border-radius: 12px;
  font-size: 0.87rem;
  line-height: 1.45;
  background: rgba(249, 115, 22, 0.1);
  border: 1px solid rgba(249, 115, 22, 0.28);
  color: #c2410c;
}
.forced-banner svg { flex: none; margin-top: 1px; }

.password-checks {
  list-style: none;
  margin: 10px 0 18px;
  padding: 0;
  display: grid;
  gap: 7px;
}
.password-checks li {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 0.83rem;
  opacity: 0.65;
}
.password-checks li i {
  width: 15px;
  height: 15px;
  flex: none;
  border-radius: 50%;
  border: 1.5px solid currentColor;
  opacity: 0.4;
}
.password-checks li.ok { opacity: 1; color: #15803d; }
.password-checks li.ok i {
  border-color: #15803d;
  background: #15803d;
  box-shadow: inset 0 0 0 2px #fff, inset 0 0 0 3px #15803d;
  opacity: 1;
}

.mismatch { margin: -8px 0 14px; font-size: 0.83rem; color: #dc2626; }
.signout-note { margin-top: 18px; font-size: 0.8rem; opacity: 0.6; line-height: 1.5; }
</style>
