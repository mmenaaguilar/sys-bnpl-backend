import { Logger } from '@nestjs/common';
import type { LoginCodeSender } from '../../contracts/login-code-sender.interface.js';
import { ResendLoginCodeSender } from './resend-login-code.sender.js';

describe('ResendLoginCodeSender', () => {
  const setup = (respond: () => Response, fallback?: LoginCodeSender) => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => respond());
    const sender = new ResendLoginCodeSender({
      apiKey: 're_clave',
      from: 'sys-bnpl <acceso@example.com>',
      fallback,
      fetch,
    });
    return { fetch, send: () => sender.send('nora@example.com', '048291') };
  };

  beforeEach(() => {
    Logger.overrideLogger(false);
  });

  it('envía el código solo a quien lo pidió', async () => {
    const { fetch, send } = setup(() => Response.json({ id: '1' }));
    await send();

    const init = fetch.mock.calls[0]?.[1];
    expect(new Headers(init?.headers).get('Authorization')).toBe(
      'Bearer re_clave',
    );
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({
      from: 'sys-bnpl <acceso@example.com>',
      to: ['nora@example.com'],
    });
    expect(body.text).toContain('048291');
    expect(body.text).toContain('10 minutos');
  });

  it.each([
    ['lo rechaza', () => Response.json({}, { status: 403 })],
    [
      'no responde',
      () => {
        throw new TypeError('fetch failed');
      },
    ],
  ])('si Resend %s, avisa o usa el reemplazo', async (_case, respond) => {
    await expect(setup(respond).send()).rejects.toThrow('No pudimos enviar');

    const fallback = { send: vi.fn(async () => undefined) };
    await setup(respond, fallback).send();
    expect(fallback.send).toHaveBeenCalledWith('nora@example.com', '048291');
  });
});
