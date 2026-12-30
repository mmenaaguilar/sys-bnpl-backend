import { isPrivateAddress, publicLookup } from './public-lookup.js';

describe('publicLookup', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.20.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '0.0.0.0',
    '::1',
    '::ffff:127.0.0.1',
    'fd00::1',
    'fe80::1',
  ])('%s es de una red interna', (address) => {
    expect(isPrivateAddress(address)).toBe(true);
  });

  it.each(['8.8.8.8', '172.32.0.1', '2606:4700::1111'])(
    '%s es pública',
    (address) => {
      expect(isPrivateAddress(address)).toBe(false);
    },
  );

  it('un nombre que lleva a esta computadora se rechaza', async () => {
    const error = await new Promise((resolve) =>
      publicLookup('localhost', {}, resolve),
    );

    expect(error).toMatchObject({
      message: 'El dominio lleva a una red interna.',
    });
  });
});
