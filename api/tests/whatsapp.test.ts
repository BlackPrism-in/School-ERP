import { afterEach, describe, expect, it, vi } from 'vitest'
import { resetEnvCache } from '../src/env.js'
import { sendLoginCode } from '../src/lib/whatsapp.js'

describe('WhatsApp cloud driver', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    resetEnvCache()
  })

  function useCloud(response: Response) {
    vi.stubEnv('WHATSAPP_DRIVER', 'cloud')
    vi.stubEnv('WHATSAPP_TOKEN', 'test-token')
    vi.stubEnv('WHATSAPP_PHONE_NUMBER_ID', '1234567890')
    resetEnvCache()
    const fetchMock = vi.fn().mockResolvedValue(response)
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('sends the template with the code in the body and the button', async () => {
    const fetchMock = useCloud(new Response('{"messages":[{"id":"x"}]}', { status: 200 }))
    expect(await sendLoginCode({ to: '+919800000001', code: '123456' })).toEqual({ delivered: true })
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toContain('/1234567890/messages')
    const body = JSON.parse(init.body as string)
    expect(body.to).toBe('919800000001')
    expect(body.template.name).toBe('edunova_login')
    expect(body.template.components[1]).toMatchObject({ sub_type: 'url', index: '0' })
  })

  it("reports Meta's reason when a send is refused", async () => {
    useCloud(
      new Response(
        JSON.stringify({ error: { code: 132001, message: '(#132001) Template name does not exist in the translation', error_data: { details: 'template name (edunova_login) does not exist in en' } } }),
        { status: 404 },
      ),
    )
    const res = await sendLoginCode({ to: '+919800000001', code: '123456' })
    expect(res.delivered).toBe(false)
    expect(res.error).toBe('whatsapp_http_404: 132001 template name (edunova_login) does not exist in en')
    expect(res.error).not.toContain('test-token')
  })
})
