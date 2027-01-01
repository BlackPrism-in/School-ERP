import { createHash, randomBytes } from 'node:crypto'
import type { FastifyInstance, FastifyReply } from 'fastify'
import { z } from 'zod'
import type { Tx } from '../../db/client.js'
import type { Principal } from '../../plugins/context.js'
import { badRequest, conflict, notFound } from '../../lib/errors.js'
import { withoutHiddenData } from '../../lib/photo.js'
import { assertStudentInScope } from '../../rbac/scope.js'
import { loadEditable } from '../homework/routes.js'

/** Photos and PDFs on homework, and students' photos. Kept in the database: see migration 0018. */

const MAX_BYTES = 4 * 1024 * 1024
const MAX_FILES = 3
/** The browser makes a student's photo small before sending it. */
const MAX_PHOTO = 300 * 1024
const LINK_MINUTES = 5

/** What the bytes really are; the sender's word for it is not enough. */
function sniff(b: Buffer): 'image/jpeg' | 'image/png' | 'application/pdf' | null {
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg'
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf'
  return null
}

/** SQL for the list of files on one record, as JSON. */
export function attachments(tx: Tx, ownerType: string, ownerId: ReturnType<Tx>) {
  return tx`coalesce((
    select json_agg(json_build_object('id', d.id, 'name', d.file_name, 'type', d.mime_type, 'size', d.size_bytes) order by d.created_at)
      from document d where d.owner_type = ${ownerType} and d.owner_id = ${ownerId} and d.deleted_at is null
  ), '[]'::json)`
}

type FileRow = { id: string; file_name: string; mime_type: string; content: Buffer }

/** The file, if this person may see the homework or the child it is of; otherwise 404. */
async function assertReadable(tx: Tx, principal: Principal, id: string): Promise<void> {
  const userId = principal.user.userId
  const [photo] = await tx<{ owner_id: string }[]>`
    select owner_id from document where id = ${id} and owner_type = 'student' and category = 'photo' and deleted_at is null
  `
  if (photo) {
    if (!principal.permissions.has('student.read')) throw notFound('No such file.')
    return assertStudentInScope(tx, principal.scope, photo.owner_id)
  }
  const [row] = await tx`
    select 1
      from document d
      join homework h on h.id = d.owner_id and h.deleted_at is null
     where d.id = ${id} and d.owner_type = 'homework' and d.deleted_at is null
       and (${principal.scope.kind === 'all' && principal.permissions.has('homework.write')}
         or exists (
           select 1 from staff st
            where st.user_id = ${userId}
              and (exists (select 1 from teaching_assignment ta where ta.staff_id = st.id and ta.section_id = h.section_id)
                or exists (select 1 from section sec where sec.id = h.section_id and sec.class_teacher_id = st.id)))
         or exists (
           select 1 from guardian g
             join student_guardian sg on sg.guardian_id = g.id
             join enrolment e on e.student_id = sg.student_id and e.section_id = h.section_id
            where g.user_id = ${userId} and g.deleted_at is null))
  `
  if (!row) throw notFound('No such file.')
}

async function load(tx: Tx, id: string): Promise<FileRow> {
  const [file] = await tx<FileRow[]>`
    select d.id, d.file_name, d.mime_type, b.content
      from document d join document_blob b on b.document_id = d.id
     where d.id = ${id} and d.deleted_at is null
  `
  if (!file) throw notFound('No such file.')
  return file
}

function send(reply: FastifyReply, file: FileRow) {
  return reply
    .type(file.mime_type)
    .header('content-disposition', `inline; filename*=UTF-8''${encodeURIComponent(file.file_name)}`)
    .header('cache-control', 'private, max-age=3600')
    .header('content-security-policy', "default-src 'none'; sandbox")
    .header('x-content-type-options', 'nosniff')
    // The website shows photos in its own pages, from a sister address.
    .header('cross-origin-resource-policy', 'same-site')
    .send(file.content)
}

/** The picture itself goes; the line saying there was one stays. */
async function removePhoto(tx: Tx, studentId: string): Promise<boolean> {
  const old = await tx<{ id: string }[]>`
    update document set deleted_at = now()
     where owner_type = 'student' and category = 'photo' and owner_id = ${studentId} and deleted_at is null returning id
  `
  for (const d of old) await tx`delete from document_blob where document_id = ${d.id}`
  return old.length > 0
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex')
const idParam = z.object({ id: z.string().uuid() })

export async function fileRoutes(app: FastifyInstance) {
  app.addContentTypeParser(['image/jpeg', 'image/png', 'application/pdf'], { parseAs: 'buffer', bodyLimit: MAX_BYTES }, (_r, body, done) =>
    done(null, body),
  )

  app.post('/homework/:id/files', { bodyLimit: MAX_BYTES }, async (request, reply) => {
    const principal = request.require('homework.write')
    const { id } = idParam.parse(request.params)
    const { name } = z.object({ name: z.string().trim().min(1).max(120) }).parse(request.query)
    const type = Buffer.isBuffer(request.body) ? sniff(request.body) : null
    if (!type) throw badRequest('Attach a JPG or PNG photo, or a PDF.')
    const sent = request.body as Buffer
    const content = type === 'application/pdf' ? sent : withoutHiddenData(sent, type)
    if (!content) throw badRequest('That photo could not be read. Try another one.')

    return request.tx(async (tx) => {
      await loadEditable(tx, principal, id)
      await tx`select 1 from homework where id = ${id} for update`
      const [count] = await tx<{ n: string }[]>`
        select count(*) as n from document where owner_type = 'homework' and owner_id = ${id} and deleted_at is null
      `
      if (Number(count!.n) >= MAX_FILES) throw conflict(`Homework can have up to ${MAX_FILES} files.`)
      const [doc] = await tx<{ id: string }[]>`
        insert into document (tenant_id, owner_type, owner_id, file_name, storage_path, mime_type, size_bytes, uploaded_by)
        values (app_current_tenant(), 'homework', ${id}, ${name}, 'database', ${type}, ${content.length}, ${principal.user.userId})
        returning id
      `
      await tx`insert into document_blob (document_id, tenant_id, content) values (${doc!.id}, app_current_tenant(), ${content})`
      reply.code(201)
      return { id: doc!.id, name, type, size: content.length }
    })
  })

  /** One photo for each student. A new one takes the old one's place. */
  app.post('/students/:id/photo', { bodyLimit: MAX_BYTES }, async (request, reply) => {
    const principal = request.require('student.write')
    const { id } = idParam.parse(request.params)
    const type = Buffer.isBuffer(request.body) ? sniff(request.body) : null
    if (type !== 'image/jpeg' && type !== 'image/png') throw badRequest('Choose a JPG or PNG photo.')
    const content = withoutHiddenData(request.body as Buffer, type)
    if (!content) throw badRequest('That photo could not be read. Try another one.')
    if (content.length > MAX_PHOTO) throw badRequest('That photo is too large. It can be up to 300 KB.')

    return request.tx(async (tx) => {
      const [student] = await tx`select 1 from student where id = ${id} and deleted_at is null for update`
      if (!student) throw notFound('No such student.')
      await removePhoto(tx, id)
      const [doc] = await tx<{ id: string }[]>`
        insert into document (tenant_id, owner_type, owner_id, category, file_name, storage_path, mime_type, size_bytes, is_sensitive, uploaded_by)
        values (app_current_tenant(), 'student', ${id}, 'photo', 'photo', 'database', ${type}, ${content.length}, true, ${principal.user.userId})
        returning id
      `
      await tx`insert into document_blob (document_id, tenant_id, content) values (${doc!.id}, app_current_tenant(), ${content})`
      reply.code(201)
      return { photoId: doc!.id }
    })
  })

  app.delete('/students/:id/photo', async (request) => {
    request.require('student.write')
    const { id } = idParam.parse(request.params)
    return request.tx(async (tx) => {
      if (!(await removePhoto(tx, id))) throw notFound('This student has no photo.')
      return { id, removed: true }
    })
  })

  app.get('/files/:id', async (request, reply) => {
    const principal = request.requirePrincipal()
    const { id } = idParam.parse(request.params)
    const file = await request.tx(async (tx) => {
      await assertReadable(tx, principal, id)
      return load(tx, id)
    })
    return send(reply, file)
  })

  /** A five-minute link the phone can hand to its own PDF viewer. */
  app.post('/files/:id/link', async (request) => {
    const principal = request.requirePrincipal()
    const { id } = idParam.parse(request.params)
    const token = randomBytes(32).toString('base64url')
    await request.tx(async (tx) => {
      await assertReadable(tx, principal, id)
      await tx`delete from document_link where expires_at < now()`
      await tx`
        insert into document_link (token_hash, tenant_id, document_id, expires_at)
        values (${hash(token)}, app_current_tenant(), ${id}, now() + make_interval(mins => ${LINK_MINUTES}))
      `
    })
    return { path: `/files/open/${token}` }
  })

  app.get('/files/open/:token', { config: { public: true } }, async (request, reply) => {
    const { token } = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).parse(request.params)
    const file = await request.tx(async (tx) => {
      const [link] = await tx<{ document_id: string }[]>`
        select document_id from document_link where token_hash = ${hash(token)} and expires_at > now()
      `
      if (!link) throw notFound('This link has expired. Open the file again from the app.')
      return load(tx, link.document_id)
    })
    return send(reply, file)
  })

  app.delete('/files/:id', async (request) => {
    const principal = request.require('homework.write')
    const { id } = idParam.parse(request.params)
    return request.tx(async (tx) => {
      const [doc] = await tx<{ owner_id: string }[]>`
        select owner_id from document where id = ${id} and owner_type = 'homework' and deleted_at is null
      `
      if (!doc) throw notFound('No such file.')
      await loadEditable(tx, principal, doc.owner_id)
      await tx`update document set deleted_at = now() where id = ${id}`
      await tx`delete from document_blob where document_id = ${id}`
      return { id, removed: true }
    })
  })
}
