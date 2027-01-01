<script setup lang="ts">
import { ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { useMutation } from '@tanstack/vue-query'
import { CheckCircle2, Copy, Download, KeyRound, LogOut, ShieldCheck, ShieldAlert, Smartphone } from 'lucide-vue-next'
import { auth } from '../api/endpoints'
import { ApiError } from '../api/client'
import CodeInput from '../components/CodeInput.vue'
import QrCode from '../components/QrCode.vue'
import { clearSession, currentUser, refreshSession, primaryRoleLabel } from '../session'

const user = currentUser
const router = useRouter()

const secret = ref('')
const otpauthUri = ref('')
const code = ref('')
const recoveryCodes = ref<string[]>([])
const error = ref('')
const copied = ref(false)
/** What someone who already has two-factor is changing. */
const changing = ref<'' | 'codes' | 'app'>('')
const useRecoveryCode = ref(false)

const begin = useMutation({
  mutationFn: () => auth.mfaBegin(changing.value === 'app' ? code.value.trim() : undefined),
  onSuccess: (result) => {
    code.value = ''
    secret.value = result.secret
    otpauthUri.value = result.otpauthUri
    error.value = ''
  },
  onError: (caught) => {
    error.value = caught instanceof ApiError ? caught.message : 'Could not start setup.'
    code.value = ''
  },
})

const confirm = useMutation({
  mutationFn: () => auth.mfaConfirm(code.value.trim(), changing.value === 'app'),
  onSuccess: async (result) => {
    recoveryCodes.value = result.recoveryCodes
    secret.value = ''
    otpauthUri.value = ''
    error.value = ''
    await refreshSession()
  },
  onError: (caught) => {
    error.value = caught instanceof ApiError ? caught.message : 'Could not verify that code.'
    code.value = ''
  },
})

function start(what: '' | 'codes' | 'app') {
  changing.value = what
  useRecoveryCode.value = false
  secret.value = ''
  code.value = ''
  error.value = ''
}

const signOutError = ref('')
const signOutAll = useMutation({
  mutationFn: auth.logoutAll,
  onSuccess: async () => {
    clearSession()
    await router.replace({ name: 'login' })
  },
  onError: (caught) => {
    signOutError.value = caught instanceof ApiError ? caught.message : 'Could not sign out your devices.'
  },
})

async function copyRecovery() {
  await navigator.clipboard.writeText(recoveryCodes.value.join('\n'))
  copied.value = true
  setTimeout(() => (copied.value = false), 2000)
}

function downloadRecovery() {
  const text = [
    'EduNova recovery codes',
    `Account: ${user.value?.email ?? user.value?.displayName ?? ''}`,
    `Made on: ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}`,
    '',
    'Use one if you lose your phone. Each code works once.',
    'Keep this file private. Making new codes cancels these.',
    '',
    ...recoveryCodes.value,
    '',
  ].join('\r\n')
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'edunova-recovery-codes.txt'
  link.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <div class="page-head">
    <div>
      <p class="eyebrow">{{ primaryRoleLabel }}</p>
      <h1>Account security</h1>
      <p>{{ user?.email }}</p>
    </div>
  </div>

  <article class="panel">
    <div class="panel-head">
      <div><h3>Password</h3><p>Only needed if you sign in with email. If you have never set one, use “Forgot password” on the sign-in page.</p></div>
    </div>
    <RouterLink class="action-link" to="/change-password?voluntary=1">
      <KeyRound :size="16" /> Change password
    </RouterLink>
  </article>

  <article class="panel">
    <div class="panel-head">
      <div>
        <h3>Your devices</h3>
        <p>You stay signed in until you sign out. Lost a phone or used a shared computer? Sign out everywhere, including here.</p>
      </div>
    </div>
    <button class="action-link" :disabled="signOutAll.isPending.value" @click="signOutAll.mutate()">
      <LogOut :size="16" /> {{ signOutAll.isPending.value ? 'Signing out…' : 'Sign out everywhere' }}
    </button>
    <p v-if="signOutError" class="login-error">{{ signOutError }}</p>
  </article>

  <article class="panel">
    <div class="panel-head">
      <div>
        <h3>Two-factor authentication</h3>
        <p>A code from an authenticator app, on top of your WhatsApp code or password.</p>
      </div>
    </div>

    <!-- Already on -->
    <div v-if="user?.mfaEnabled && !recoveryCodes.length && !secret">
      <div class="status-row on">
        <ShieldCheck :size="19" />
        <div>
          <strong>Two-factor authentication is on</strong>
          <p>You’ll be asked for a code from your authenticator app each time you sign in.</p>
        </div>
      </div>

      <h4>Recovery codes</h4>
      <p class="hint">They let you in if you lose your phone. If you didn’t save them, make new ones. The old codes stop working.</p>
      <button v-if="changing !== 'codes'" class="action-link" @click="start('codes')"><KeyRound :size="16" /> Make new recovery codes</button>
      <form v-else class="replace-form" @submit.prevent="confirm.mutate()">
        <p class="hint">Enter the 6-digit code from your authenticator app.</p>
        <CodeInput
          v-model="code" label="Authentication code" :busy="confirm.isPending.value"
          :invalid="!!error && !code" @update:model-value="error = ''"
        />
        <p v-if="error" class="login-error" role="alert">{{ error }}</p>
        <div class="code-buttons">
          <button class="primary" :disabled="confirm.isPending.value || code.length < 6">
            {{ confirm.isPending.value ? 'Making codes…' : 'Make new codes' }}
          </button>
          <button type="button" class="action-link" @click="start('')">Cancel</button>
        </div>
      </form>

      <h4 class="next">Authenticator app</h4>
      <p class="hint">New phone, or a different app? The old one keeps working until the new one is set up.</p>
      <button v-if="changing !== 'app'" class="action-link" @click="start('app')"><Smartphone :size="16" /> Change authenticator app</button>
      <form v-else class="replace-form" @submit.prevent="begin.mutate()">
        <template v-if="useRecoveryCode">
          <label class="hint" for="recovery-code">Enter one of your saved recovery codes. It can’t be used again.</label>
          <input
            id="recovery-code" v-model="code" class="recovery-input" autocomplete="off" autocapitalize="characters"
            spellcheck="false" placeholder="ABCD-2345-EFGH-6789" required @input="error = ''"
          />
        </template>
        <template v-else>
          <p class="hint">Enter the 6-digit code from the app you use now.</p>
          <CodeInput
            v-model="code" label="Current authentication code" :busy="begin.isPending.value"
            :invalid="!!error && !code" @update:model-value="error = ''"
          />
        </template>
        <p v-if="error" class="login-error" role="alert">{{ error }}</p>
        <button type="button" class="switch" @click="useRecoveryCode = !useRecoveryCode; code = ''; error = ''">
          {{ useRecoveryCode ? 'Use my authenticator app' : 'Lost that phone? Use a recovery code' }}
        </button>
        <div class="code-buttons">
          <button class="primary" :disabled="begin.isPending.value || code.trim().length < 6">
            {{ begin.isPending.value ? 'Checking…' : 'Continue' }}
          </button>
          <button type="button" class="action-link" @click="start('')">Cancel</button>
        </div>
      </form>
    </div>

    <!-- Just enrolled: show recovery codes once -->
    <div v-else-if="recoveryCodes.length" class="recovery-block">
      <div class="status-row on">
        <CheckCircle2 :size="19" />
        <div>
          <strong>{{ changing === 'app' ? 'Your new authenticator app is ready' : changing ? 'Your new recovery codes' : 'Two-factor authentication is now on' }}</strong>
          <p>Save these recovery codes somewhere safe. Each works once, and this is the only time they’re shown.</p>
          <p v-if="changing">Your old recovery codes no longer work.{{ changing === 'app' ? ' You can delete the old EduNova entry from your old app.' : '' }}</p>
        </div>
      </div>
      <ul class="codes">
        <li v-for="rc in recoveryCodes" :key="rc">{{ rc }}</li>
      </ul>
      <div class="code-buttons">
        <button class="primary" @click="downloadRecovery"><Download :size="16" /> Download codes</button>
        <button class="action-link" @click="copyRecovery">
          <Copy :size="15" /> {{ copied ? 'Copied' : 'Copy all codes' }}
        </button>
      </div>
    </div>

    <!-- Enrolment in progress -->
    <div v-else-if="secret" class="enrol">
      <ol>
        <li>On your phone, open an authenticator app (Google Authenticator, Microsoft Authenticator, Authy…).</li>
        <li>
          Add an account and scan this QR code:
          <QrCode class="qr-code" :text="otpauthUri" label="QR code for your authenticator app" />
          <a class="action-link same-phone" :href="otpauthUri">On this phone? Open your authenticator app</a>
          <details>
            <summary>Can’t scan it? Type this key instead</summary>
            <code class="secret">{{ secret }}</code>
          </details>
        </li>
        <li>Enter the 6-digit code it shows{{ changing === 'app' ? ' for the new entry' : '' }}.</li>
      </ol>

      <form class="confirm-form" @submit.prevent="confirm.mutate()">
        <input v-model="code" aria-label="Code from the app" inputmode="numeric" autocomplete="one-time-code" placeholder="123456" maxlength="6" required />
        <button class="primary" :disabled="confirm.isPending.value || code.length < 6">
          {{ confirm.isPending.value ? 'Verifying…' : changing === 'app' ? 'Use this app' : 'Verify and turn on' }}
        </button>
        <button v-if="changing === 'app'" type="button" class="action-link" @click="start('')">Cancel</button>
      </form>
      <p v-if="error" class="login-error" role="alert">{{ error }}</p>
    </div>

    <!-- Not set up -->
    <div v-else>
      <div v-if="user?.mfaEnrolmentRequired" class="status-row warn">
        <ShieldAlert :size="19" />
        <div>
          <strong>Required for your role</strong>
          <p>Your account can open every student record in the school. Turn this on to continue.</p>
        </div>
      </div>
      <button class="primary" :disabled="begin.isPending.value" @click="begin.mutate()">
        {{ begin.isPending.value ? 'Starting…' : 'Set up two-factor authentication' }}
      </button>
      <p v-if="error" class="login-error">{{ error }}</p>
    </div>
  </article>
</template>

<style scoped>
.action-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-radius: 10px;
  border: 1px solid rgba(148, 163, 184, 0.34);
  background: none;
  font: inherit;
  font-size: 0.88rem;
  font-weight: 600;
  text-decoration: none;
  color: inherit;
  cursor: pointer;
}
.action-link:hover { background: rgba(91, 77, 247, 0.06); }

.status-row {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  margin-bottom: 16px;
  padding: 14px 16px;
  border-radius: 12px;
}
.status-row > svg { flex: none; margin-top: 1px; }
.status-row strong { display: block; margin-bottom: 3px; }
.status-row p { margin: 0; font-size: 0.86rem; line-height: 1.5; }
.status-row.on { background: rgba(22, 163, 74, 0.08); border: 1px solid rgba(22, 163, 74, 0.26); color: #15803d; }
.status-row.warn { background: rgba(249, 115, 22, 0.09); border: 1px solid rgba(249, 115, 22, 0.26); color: #9a3412; }

.enrol ol { margin: 0 0 18px; padding-left: 20px; line-height: 1.9; font-size: 0.9rem; }
.qr-code { margin: 8px 0 10px; }
.enrol summary { cursor: pointer; font-weight: 600; }
/* A phone can't scan its own screen; a computer has no authenticator to open. */
.same-phone { display: none; margin-bottom: 8px; line-height: 1.4; }
@media (pointer: coarse) { .same-phone { display: inline-flex; } }
.secret {
  display: block;
  margin-top: 6px;
  padding: 9px 12px;
  border-radius: 9px;
  font-family: ui-monospace, monospace;
  font-size: 0.9rem;
  letter-spacing: 0.06em;
  word-break: break-all;
  background: rgba(148, 163, 184, 0.14);
}
.confirm-form { display: flex; gap: 10px; flex-wrap: wrap; }
.confirm-form input {
  width: 140px;
  padding: 11px 14px;
  border-radius: 10px;
  border: 1px solid rgba(148, 163, 184, 0.34);
  font: inherit;
  font-size: 1.05rem;
  letter-spacing: 0.18em;
  text-align: center;
}
.code-buttons { display: flex; flex-wrap: wrap; gap: 10px; }
h4 { margin: 0 0 4px; font-size: 0.95rem; }
.hint { margin: 0 0 12px; font-size: 0.86rem; line-height: 1.5; color: #5f6275; }
h4.next { margin-top: 24px; }
label.hint { display: block; }
.recovery-input { width: 100%; box-sizing: border-box; padding: 11px 14px; border-radius: 10px; border: 1px solid #8a8fa3; font: inherit; letter-spacing: 0.06em; }
.switch { margin-top: 12px; padding: 4px 0; border: none; background: none; color: inherit; font: inherit; font-size: 0.86rem; text-decoration: underline; cursor: pointer; }
.replace-form { max-width: 380px; }
.replace-form .code-buttons { margin-top: 16px; }
.primary {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 11px 20px;
  border: none;
  border-radius: 10px;
  background: var(--brand, #5b4df7);
  color: #fff;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
.primary:disabled { opacity: 0.6; cursor: default; }

.codes {
  list-style: none;
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
  margin: 0 0 14px;
  padding: 16px;
  border-radius: 12px;
  background: rgba(148, 163, 184, 0.1);
  font-family: ui-monospace, monospace;
  font-size: 0.9rem;
}
@media (max-width: 520px) { .codes { grid-template-columns: 1fr; } }
</style>
