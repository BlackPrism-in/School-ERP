<script setup lang="ts">
import { ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import {
  BellRing, CalendarCheck2, Check, IndianRupee, Languages, LockKeyhole, Menu,
  MessageCircle, ReceiptText, ShieldCheck, Users, X,
} from 'lucide-vue-next'
import BrandMark from '../components/BrandMark.vue'

const router = useRouter()
const menu = ref(false)

function signIn() {
  menu.value = false
  router.push('/login')
}

/** What each person gets. `live` = in the product today; otherwise launching with the 2027–28 session. */
const audiences = [
  {
    who: 'Parents',
    icon: Users,
    points: [
      { text: 'See today’s attendance the moment the teacher marks it', live: false },
      { text: 'Read every school notice in one place, and search old ones', live: false },
      { text: 'Pay fees by UPI and get the receipt on WhatsApp', live: false },
      { text: 'One login for all your children', live: false },
    ],
  },
  {
    who: 'Teachers',
    icon: CalendarCheck2,
    points: [
      { text: 'Mark a class register in under a minute', live: true },
      { text: 'Enter marks with limits checked as you type', live: true },
      { text: 'Send a notice to one section or the whole school', live: true },
      { text: 'Mark attendance on the phone, even without signal', live: false },
    ],
  },
  {
    who: 'Office and accounts',
    icon: ReceiptText,
    points: [
      { text: 'Fee structures, concessions and receipts that never skip a number', live: true },
      { text: 'Daybook and outstanding dues, ready to print', live: true },
      { text: 'Import students from a spreadsheet, checked before anything is saved', live: true },
      { text: 'Export the day’s collections to Tally', live: false },
    ],
  },
]

const promises = [
  { icon: BellRing, title: 'Notices that arrive', body: 'App notification first, then WhatsApp, then SMS. The office sees who received and who read each one.' },
  { icon: IndianRupee, title: 'Money that adds up', body: 'One receipt per payment, enforced by the database. A payment can be reversed with a record, never quietly edited.' },
  { icon: Users, title: 'Siblings in one place', body: 'A parent switches between children without logging out, and never sees another family’s data.' },
]
</script>

<template>
  <div class="ln">
    <header class="ln-nav">
      <a href="#top" class="ln-logo" aria-label="EduNova home"><BrandMark /></a>
      <nav :class="{ open: menu }" aria-label="Main">
        <a href="#people" @click="menu = false">Who it’s for</a>
        <a href="#promise" @click="menu = false">Why schools switch</a>
        <a href="#security" @click="menu = false">Security</a>
        <button class="ln-btn ln-btn--primary" @click="signIn">Sign in</button>
      </nav>
      <button class="ln-menu" :aria-expanded="menu" aria-label="Menu" @click="menu = !menu">
        <X v-if="menu" :size="22" /><Menu v-else :size="22" />
      </button>
    </header>

    <main id="top">
      <section class="hero">
        <div class="hero-copy">
          <h1>Every school day, one glance away.</h1>
          <p class="lede">
            EduNova is the school app for Siliguri’s schools. Parents see attendance, notices and fees
            in one card. Teachers mark registers in a minute. The office keeps every rupee accounted for.
          </p>
          <div class="hero-actions">
            <button class="ln-btn ln-btn--primary ln-btn--lg" @click="signIn">Sign in to your school</button>
            <a class="ln-btn ln-btn--ghost ln-btn--lg" href="#people">See what parents get</a>
          </div>
          <div class="today-words" aria-label="Today, in English, Bengali, Hindi and Nepali">
            <span lang="en">Today</span>
            <span lang="bn">আজ</span>
            <span lang="hi">आज</span>
            <small>English, বাংলা, हिन्दी and नेपाली</small>
          </div>
        </div>

        <figure class="phone" aria-label="Preview of the parent app’s Today card">
          <div class="phone-screen">
            <div class="phone-top">
              <span class="child-avatar">AS</span>
              <div>
                <strong>Aarav Sharma</strong>
                <small>Class 5 B</small>
              </div>
              <span class="switch">2 children</span>
            </div>

            <div class="today-card">
              <svg class="today-ridge" viewBox="0 0 320 40" preserveAspectRatio="none" aria-hidden="true">
                <path d="M0 0 H320 V30 L276 38 L230 24 L196 31 L150 12 L128 19 L104 8 L62 30 L40 22 L0 34 Z" fill="#2E3A8C" /><circle cx="262" cy="13" r="6" fill="#F28C28" />
              </svg>
              <p class="today-date">Monday, 15 December</p>
              <h2>Today</h2>

              <div class="row row--leaf">
                <span class="dot"><Check :size="16" /></span>
                <div><strong>Present</strong><small>Marked 9:04 am by Ms. Rai</small></div>
              </div>
              <div class="row row--indigo">
                <span class="dot"><MessageCircle :size="15" /></span>
                <div><strong>Winter break from 24 Dec</strong><small>New notice from the principal</small></div>
              </div>
              <div class="row row--saffron">
                <span class="dot"><IndianRupee :size="15" /></span>
                <div><strong>₹6,500 due on 10 Jan</strong><small>Term 2 tuition</small></div>
                <span class="pay">Pay</span>
              </div>
            </div>
          </div>
          <figcaption>Parent app preview. Launching for the 2027–28 session.</figcaption>
        </figure>
      </section>

      <svg class="ridge-line" viewBox="0 0 1440 90" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 90 L0 70 L120 52 L190 64 L330 22 L400 44 L470 30 L610 66 L700 50 L780 58 L900 14 L980 38 L1060 26 L1180 60 L1270 46 L1440 70 L1440 90 Z" fill="#2E3A8C" />
        <circle cx="1010" cy="18" r="9" fill="#F28C28" />
      </svg>

      <section id="people" class="people">
        <div class="people-inner">
        <h2>Built around the three people who run a school day</h2>
        <p class="section-lede">
          Ticks show what schools can use today. The rest ships before the 2027–28 session starts in April.
        </p>
        <div class="people-grid">
          <article v-for="a in audiences" :key="a.who" class="person">
            <span class="person-icon"><component :is="a.icon" :size="22" /></span>
            <h3>{{ a.who }}</h3>
            <ul>
              <li v-for="p in a.points" :key="p.text" :class="{ soon: !p.live }">
                <Check v-if="p.live" :size="16" class="tick" aria-label="Available now" />
                <span v-else class="soon-dot" role="img" aria-label="Coming in April" />
                {{ p.text }}
              </li>
            </ul>
          </article>
        </div>
        </div>
      </section>

      <section id="promise" class="promise">
        <h2>What parents complain about, fixed at the source</h2>
        <div class="promise-list">
          <article v-for="p in promises" :key="p.title">
            <component :is="p.icon" :size="26" />
            <h3>{{ p.title }}</h3>
            <p>{{ p.body }}</p>
          </article>
        </div>
      </section>

      <section class="local">
        <Languages :size="30" />
        <div>
          <h2>A team in Siliguri, in your language</h2>
          <p>
            We set up your school in person, import your existing registers, and answer support calls the
            same day in Bengali, Hindi, Nepali or English.
          </p>
        </div>
      </section>

      <section id="security" class="security">
        <div class="security-head">
          <ShieldCheck :size="30" />
          <h2>Children’s data, handled like it matters</h2>
        </div>
        <ul>
          <li><LockKeyhole :size="18" />Each school’s records are walled off from every other school inside the database itself.</li>
          <li><LockKeyhole :size="18" />Teachers see only their own sections. Parents see only their own children.</li>
          <li><LockKeyhole :size="18" />Every change is recorded with who made it and when, and the record cannot be edited.</li>
          <li><LockKeyhole :size="18" />Two-step sign-in required for administrators, and consent records built for India’s data protection law.</li>
        </ul>
      </section>
    </main>

    <footer class="ln-foot">
      <BrandMark :size="30" />
      <p>Made by BlackPrism in Siliguri, West Bengal.</p>
      <nav class="foot-links" aria-label="Policies">
        <RouterLink to="/privacy">Privacy</RouterLink>
        <RouterLink to="/terms">Terms</RouterLink>
        <RouterLink to="/refunds">Refunds</RouterLink>
        <RouterLink to="/contact">Contact</RouterLink>
      </nav>
      <button class="ln-btn ln-btn--ghost" @click="signIn">Sign in</button>
    </footer>
  </div>
</template>

<style scoped>
.ln {
  --max: 1180px;
  background: var(--snow);
  color: var(--ink);
  font-family: var(--font-body);
  min-height: 100vh;
}
.ln h1, .ln h2, .ln h3 { font-family: var(--font-head); color: var(--ink); margin: 0; }

/* ---------------------------------------------------------------- nav */
.ln-nav {
  max-width: var(--max);
  margin: 0 auto;
  padding: 18px 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.ln-logo { text-decoration: none; }
.ln-nav nav { display: flex; align-items: center; gap: 28px; }
.ln-nav nav a { color: var(--slate); text-decoration: none; font-weight: 500; font-size: 0.95rem; }
.ln-nav nav a:hover { color: var(--indigo); }
.ln-menu { display: none; background: none; border: 0; color: var(--ink); padding: 8px; cursor: pointer; }

.ln-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border-radius: 999px;
  padding: 10px 20px;
  font-weight: 600;
  font-size: 0.95rem;
  border: 2px solid transparent;
  cursor: pointer;
  text-decoration: none;
  transition: background-color 0.15s, color 0.15s;
}
.ln-btn--primary { background: var(--indigo); color: #fff; }
.ln-btn--primary:hover { background: var(--indigo-dark); }
.ln-btn--ghost { background: transparent; color: var(--indigo); border-color: #c9cfee; }
.ln-btn--ghost:hover { background: var(--indigo-50); }
.ln-btn--lg { padding: 14px 26px; font-size: 1.02rem; }
.ln-btn:focus-visible, .ln a:focus-visible, .ln-menu:focus-visible {
  outline: 3px solid var(--saffron);
  outline-offset: 3px;
}

/* --------------------------------------------------------------- hero */
.hero {
  max-width: var(--max);
  margin: 0 auto;
  padding: 48px 24px 24px;
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
  gap: 56px;
  align-items: center;
}
.hero h1 {
  font-size: clamp(2.5rem, 5.2vw, 4.25rem);
  line-height: 1.02;
  font-weight: 800;
  letter-spacing: -0.02em;
  max-width: 13ch;
}
.lede { font-size: 1.15rem; line-height: 1.6; color: var(--slate); max-width: 52ch; margin: 22px 0 30px; }
.hero-actions { display: flex; flex-wrap: wrap; gap: 12px; }

.today-words { display: flex; align-items: baseline; flex-wrap: wrap; gap: 10px 18px; margin-top: 40px; }
.today-words span {
  font-family: var(--font-head);
  font-weight: 700;
  font-size: 1.6rem;
  color: var(--indigo);
}
.today-words span:nth-child(2) { color: var(--saffron-ink); }
.today-words small { flex-basis: 100%; color: var(--slate); font-size: 0.88rem; }

/* the phone */
.phone { margin: 0; justify-self: center; width: min(100%, 340px); }
.phone-screen {
  background: #fff;
  border-radius: 34px;
  padding: 18px 16px 22px;
  border: 8px solid var(--ink);
  box-shadow: 0 30px 60px -24px rgba(30, 36, 48, 0.45);
}
.phone figcaption { text-align: center; font-size: 0.85rem; color: var(--slate); margin-top: 14px; }
.phone-top { display: flex; align-items: center; gap: 10px; padding: 4px 4px 14px; }
.phone-top strong { display: block; font-size: 0.98rem; }
.phone-top small { color: var(--slate); font-size: 0.8rem; }
.child-avatar {
  width: 40px; height: 40px; border-radius: 50%;
  display: grid; place-items: center;
  background: var(--saffron-50); color: var(--saffron-ink);
  font-weight: 700; font-size: 0.9rem;
}
.switch {
  margin-left: auto; font-size: 0.75rem; font-weight: 600;
  color: var(--indigo); background: var(--indigo-50);
  padding: 5px 10px; border-radius: 999px;
}

.today-card {
  position: relative;
  background: var(--snow);
  border-radius: 22px;
  padding: 58px 14px 14px;
  overflow: hidden;
}
.today-ridge { position: absolute; inset: 0 0 auto 0; width: 100%; height: 44px; }
.today-date { margin: 0; font-size: 0.8rem; color: var(--slate); }
.today-card h2 { font-size: 1.7rem; font-weight: 800; margin: 0 0 10px; }

.row {
  display: flex; align-items: center; gap: 12px;
  background: #fff; border-radius: 16px;
  padding: 12px; margin-top: 8px;
}
.row strong { display: block; font-size: 0.93rem; }
.row small { color: var(--slate); font-size: 0.78rem; }
.dot { width: 34px; height: 34px; border-radius: 12px; display: grid; place-items: center; flex: none; }
.row--leaf .dot { background: var(--leaf-50); color: var(--leaf); }
.row--indigo .dot { background: var(--indigo-50); color: var(--indigo); }
.row--saffron .dot { background: var(--saffron-50); color: var(--saffron-ink); }
.pay {
  margin-left: auto; background: var(--saffron); color: var(--ink);
  font-weight: 700; font-size: 0.85rem; padding: 7px 16px; border-radius: 999px;
}

/* the brand line: the one bold graphic on the page */
.ridge-line { display: block; width: 100%; height: 90px; margin-top: 40px; }

/* ------------------------------------------------------------- people */
.people { background: var(--indigo); color: #fff; padding: 24px 24px 88px; }
.people-inner { max-width: var(--max); margin: 0 auto; }
.people h2 { color: #fff; font-size: clamp(1.8rem, 3.4vw, 2.6rem); line-height: 1.1; max-width: 22ch; }
.section-lede { color: #c9cfee; font-size: 1.05rem; line-height: 1.6; margin-top: 14px; margin-bottom: 40px; max-width: 60ch; }
.people-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; }
.person { background: #fff; color: var(--ink); border-radius: 24px; padding: 26px; }
.person-icon {
  width: 46px; height: 46px; border-radius: 15px; display: grid; place-items: center;
  background: var(--saffron-50); color: var(--saffron-ink); margin-bottom: 14px;
}
.person h3 { font-size: 1.35rem; margin-bottom: 12px; }
.person ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 12px; }
.person li { display: flex; gap: 10px; align-items: flex-start; line-height: 1.45; font-size: 0.96rem; }
.person li.soon { color: var(--slate); }
.tick { color: var(--leaf); flex: none; margin-top: 3px; }
.soon-dot {
  width: 12px; height: 12px; border-radius: 50%; flex: none; margin: 5px 2px 0;
  border: 2px solid var(--saffron);
}

/* ------------------------------------------------------------ promise */
.promise { max-width: var(--max); margin: 0 auto; padding: 88px 24px 40px; }
.promise h2 { font-size: clamp(1.8rem, 3.4vw, 2.6rem); line-height: 1.1; max-width: 22ch; }
.promise-list { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 40px; margin-top: 40px; }
.promise-list svg { color: var(--indigo); }
.promise-list h3 { font-size: 1.3rem; margin: 12px 0 8px; }
.promise-list p { margin: 0; color: var(--slate); line-height: 1.6; }

/* -------------------------------------------------------------- local */
.local {
  max-width: var(--max); margin: 48px auto; padding: 32px; display: flex; gap: 22px;
  background: var(--saffron-50); border-radius: 28px; align-items: flex-start;
}
.local > svg { color: var(--saffron-ink); flex: none; margin-top: 4px; }
.local h2 { font-size: 1.6rem; }
.local p { margin: 8px 0 0; line-height: 1.6; color: #4a3a2a; max-width: 64ch; }

/* ----------------------------------------------------------- security */
.security { max-width: var(--max); margin: 0 auto; padding: 40px 24px 80px; }
.security-head { display: flex; align-items: center; gap: 14px; color: var(--leaf); }
.security h2 { font-size: 1.8rem; }
.security ul { list-style: none; padding: 0; margin: 24px 0 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 40px; }
.security li { display: flex; gap: 12px; line-height: 1.55; color: var(--ink); }
.security li svg { color: var(--leaf); flex: none; margin-top: 3px; }

/* ------------------------------------------------------------- footer */
.ln-foot {
  max-width: var(--max); margin: 0 auto; padding: 28px 24px 40px;
  display: flex; align-items: center; gap: 18px; border-top: 1px solid var(--line);
}
.ln-foot p { margin: 0; color: var(--slate); flex: 1; }

/* ---------------------------------------------------------- responsive */
@media (max-width: 900px) {
  .hero { grid-template-columns: 1fr; gap: 40px; padding-top: 24px; }
  .people-grid, .promise-list, .security ul { grid-template-columns: 1fr; }
  .promise-list { gap: 28px; }
}
@media (max-width: 720px) {
  .ln-menu { display: block; }
  .ln-nav { position: relative; }
  .ln-nav nav {
    display: none; position: absolute; top: 100%; left: 12px; right: 12px; z-index: 10;
    flex-direction: column; align-items: stretch; gap: 4px;
    background: #fff; border-radius: 20px; padding: 12px;
    box-shadow: 0 20px 40px -20px rgba(30, 36, 48, 0.35);
  }
  .ln-nav nav.open { display: flex; }
  .ln-nav nav a { padding: 12px; }
  .local { margin: 32px 16px; padding: 24px; flex-direction: column; }
  .ln-foot { flex-wrap: wrap; }
}
@media (prefers-reduced-motion: reduce) {
  .ln-btn { transition: none; }
}
.foot-links { display: flex; flex-wrap: wrap; gap: 18px; }
.foot-links a { color: var(--slate); font-weight: 600; text-decoration: none; }
.foot-links a:hover { color: var(--indigo); text-decoration: underline; text-underline-offset: 4px; }
</style>
