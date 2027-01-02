<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import BrandMark from '../components/BrandMark.vue'

const COMPANY = {
  name: 'BlackPrism Private Limited',
  cin: 'U62013WB2026PTC294998',
  place: 'Siliguri, West Bengal, India',
  email: 'contact@blackprism.in',
  phone: '+91 70014 41439',
  hours: 'Monday to Friday, 9 am to 6 pm',
}
const UPDATED = '25 December 2026'

type Section = { title: string; body?: string[]; list?: string[] }
type Page = { title: string; intro: string; sections: Section[] }

/** Keep these in step with what the product really does; schools and parents rely on them. */
const pages: Record<string, Page> = {
  privacy: {
    title: 'Privacy policy',
    intro: 'What EduNova stores about students, parents and staff, why, and who can see it.',
    sections: [
      {
        title: 'Who is responsible',
        body: [
          'Your school decides what is recorded about a student and why. BlackPrism runs EduNova for the school and handles the records on its instructions.',
          'For most questions about a child’s record, the school office is the right first stop. You can also write to us.',
        ],
      },
      {
        title: 'What is stored',
        list: [
          'Students: name, admission number, date of birth, class, address, attendance, marks, fees, and blood group or medical notes if the school records them.',
          'For government forms (UDISE+, APAAR and the exam board), if the school fills them in: social category, minority group, mother tongue, nationality, whether the family is below the poverty line, any disability, and the student’s PEN and APAAR ID. Aadhaar numbers are not stored.',
          'Parents and guardians: name, mobile number, relationship to the child, and email if given.',
          'Staff: name, mobile number, role, classes taught, and email if given.',
          'Sign-ins and changes: time, internet address, browser or app, and which records were changed by whom.',
        ],
      },
      {
        title: 'What it is used for',
        body: ['To run the school day: registers, marks, notices, fees and receipts, and to keep accounts secure. We do not sell this information, show advertising, or use it to build profiles of children.'],
      },
      {
        title: 'Who can see it',
        body: ['Teachers see their own classes. Parents see their own children. The school office and accounts staff see what their work needs. Details kept for government forms are seen by the school office only, and it is the school that gives them to the government. Each school’s records are kept apart from every other school’s.'],
      },
      {
        title: 'Companies that help us run EduNova',
        list: [
          'Supabase stores the database, in Mumbai, India.',
          'Render runs the application server, in Singapore. Records pass through it when you use EduNova.',
          'Vercel delivers the website.',
          'Meta (WhatsApp) delivers sign-in codes to your mobile number.',
          'Resend delivers account emails, such as password resets.',
          'Google Fonts supplies the lettering on the website and receives your internet address when it loads.',
        ],
      },
      {
        title: 'Cookies',
        body: ['The website uses one cookie, which keeps you signed in until you sign out or have not used EduNova for 90 days. There are no advertising or tracking cookies.'],
      },
      {
        title: 'How long it is kept',
        body: ['Records are kept for as long as the school needs them and the law requires, for example for fee accounts. When a school stops using EduNova, it can ask for a copy of its records and for them to be deleted.'],
      },
      {
        title: 'Your choices',
        body: ['You can ask to see, correct or delete personal information, or withdraw a consent you gave. Ask the school office, or write to us and we will work with the school. Some records, such as fee receipts, may have to be kept by law.'],
      },
    ],
  },
  terms: {
    title: 'Terms of use',
    intro: 'The rules for using EduNova. A school’s own agreement with BlackPrism comes first where the two differ.',
    sections: [
      {
        title: 'Your account',
        list: [
          'Accounts are for people the school has registered: staff, parents, guardians and students.',
          'Sign-in codes are for you alone. Do not share them, even with school staff or with us.',
          'Tell the school office if your number changes or your phone is lost. “Sign out everywhere” on the Security page ends every session.',
        ],
      },
      {
        title: 'Using it fairly',
        list: [
          'Open only the records you are meant to see, and do not pass on other people’s information.',
          'Do not try to break, overload or get around the security of the service.',
          'The school may close an account that is misused or no longer needed.',
        ],
      },
      {
        title: 'School records',
        body: ['The school enters the attendance, marks, fees and notices you see, and is responsible for them being right. If something looks wrong, ask the school office to check it.'],
      },
      {
        title: 'Availability',
        body: ['We work to keep EduNova running and to fix faults quickly, but it can be unavailable at times. For anything urgent about a child, contact the school directly.'],
      },
      {
        title: 'Changes and law',
        body: ['We may update these terms and will change the date on this page when we do. Indian law applies.'],
      },
    ],
  },
  refunds: {
    title: 'Refunds and cancellations',
    intro: 'School fees belong to the school, so the school decides on refunds.',
    sections: [
      {
        title: 'Paying today',
        body: ['Fees are paid at the school office, which gives a numbered receipt. Online payment is not open yet.'],
      },
      {
        title: 'Asking for a refund',
        body: ['Contact the school office with the receipt number and the reason. The school decides under its own fee rules. A refund is recorded against the original receipt, which is never edited or deleted.'],
      },
      {
        title: 'Paid twice, or the wrong amount',
        body: ['Tell the school office as soon as you notice. The office can reverse the extra payment and correct the balance.'],
      },
      {
        title: 'Schools that buy EduNova',
        body: ['Cancellation and refunds of EduNova’s own charges are set out in the school’s agreement with BlackPrism.'],
      },
    ],
  },
  contact: {
    title: 'Contact',
    intro: 'For attendance, marks, fees or a wrong mobile number, ask your school office first: only the school can change its records.',
    sections: [],
  },
}

const route = useRoute()
const key = computed(() => String(route.name))
const page = computed(() => pages[key.value]!)
const links = [
  ['privacy', 'Privacy'],
  ['terms', 'Terms'],
  ['refunds', 'Refunds'],
  ['contact', 'Contact'],
] as const
</script>

<template>
  <div class="legal">
    <header>
      <RouterLink to="/" aria-label="EduNova home"><BrandMark /></RouterLink>
      <nav aria-label="Policies">
        <RouterLink v-for="[name, label] in links" :key="name" :to="{ name }">{{ label }}</RouterLink>
      </nav>
    </header>
    <main>
      <h1>{{ page.title }}</h1>
      <p class="intro">{{ page.intro }}</p>

      <section v-for="s in page.sections" :key="s.title">
        <h2>{{ s.title }}</h2>
        <p v-for="b in s.body" :key="b">{{ b }}</p>
        <ul v-if="s.list"><li v-for="l in s.list" :key="l">{{ l }}</li></ul>
      </section>

      <section>
        <h2>{{ key === 'contact' ? 'EduNova support' : 'Contact us' }}</h2>
        <dl>
          <div><dt>Email</dt><dd><a :href="`mailto:${COMPANY.email}`">{{ COMPANY.email }}</a></dd></div>
          <div><dt>Phone</dt><dd><a :href="`tel:${COMPANY.phone.replace(/\s/g, '')}`">{{ COMPANY.phone }}</a></dd></div>
          <div><dt>Hours</dt><dd>{{ COMPANY.hours }}</dd></div>
          <div><dt>Company</dt><dd>{{ COMPANY.name }}, {{ COMPANY.place }}<br>CIN {{ COMPANY.cin }}</dd></div>
        </dl>
      </section>
      <p v-if="key !== 'contact'" class="updated">Last updated {{ UPDATED }}</p>
    </main>
  </div>
</template>

<style scoped>
.legal { min-height: 100vh; background: var(--snow); color: var(--ink); font-family: var(--font-body); }
header { max-width: 1100px; margin: 0 auto; padding: 18px 24px; display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
/* The app's own header rules are for the signed-in shell. */
header { height: auto; background: none; border: 0; position: static; }
header a { text-decoration: none; }
nav { display: flex; gap: 20px; }
nav a { color: var(--slate); font-weight: 600; padding: 6px 0; border-bottom: 3px solid transparent; }
nav a.router-link-active { color: var(--indigo); border-color: var(--saffron); }
main { max-width: 68ch; margin: 0 auto; padding: 40px 24px 96px; font-size: 1.02rem; line-height: 1.65; }
h1 { font-family: var(--font-head); font-size: clamp(2.1rem, 5vw, 3rem); font-weight: 800; line-height: 1.1; margin: 0 0 14px; }
.intro { font-size: 1.15rem; color: var(--slate); margin: 0 0 12px; }
h2 { font-family: var(--font-head); font-size: 1.3rem; margin: 38px 0 8px; }
section p { margin: 0 0 10px; }
ul { margin: 0; padding-left: 20px; }
li { margin-bottom: 8px; }
dl { margin: 0; }
dl div { display: grid; grid-template-columns: 92px 1fr; gap: 12px; padding: 10px 0; border-top: 1px solid var(--line); }
dt { color: var(--slate); }
dd { margin: 0; }
main a { color: var(--indigo); font-weight: 600; }
.updated { margin-top: 36px; color: var(--slate); font-size: 0.92rem; }
a:focus-visible { outline: 3px solid var(--saffron); outline-offset: 3px; }
</style>
