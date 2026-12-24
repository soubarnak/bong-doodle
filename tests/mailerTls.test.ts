import { expect, it, vi } from 'vitest'
import nodemailer from 'nodemailer'

vi.mock('nodemailer', () => ({ default: { createTransport: vi.fn() } }))
vi.mock('../server/env.ts', () => ({
  env: { SMTP_HOST: '127.0.0.1', SMTP_PORT: 2465, SMTP_SECURE: true, SMTP_TLS_SERVERNAME: 'mail.example.org' },
}))

it('verifies the mail server certificate by name when connecting through a local relay', async () => {
  await import('../server/mailer.ts')
  expect(nodemailer.createTransport).toHaveBeenCalledWith(
    expect.objectContaining({ host: '127.0.0.1', secure: true, tls: { servername: 'mail.example.org' } }),
  )
})
