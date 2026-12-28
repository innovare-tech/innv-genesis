import { createHmac } from 'crypto';
import {
  DEFAULT_WEBHOOK_TOLERANCE_MS,
  verifyWebhookSignature,
} from '../utils/verify-signature';

const NOW = 1_798_459_200_000;
const secret = 'my-webhook-secret';
const body = '{"event":"bot_decision","message":"Olá, João 👋"}';

/** Mesma conta do `buildWebhookSignature` do ms-innv-logos-engine. */
function sign(rawBody: string, sec = secret, timestamp = NOW): string {
  const hex = createHmac('sha256', sec)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
  return `t=${timestamp},sha256=${hex}`;
}

describe('verifyWebhookSignature', () => {
  beforeEach(() => {
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('aceita a assinatura certa, com corpo em texto ou Buffer', () => {
    expect(verifyWebhookSignature(body, sign(body), secret)).toBe(true);
    expect(verifyWebhookSignature(Buffer.from(body), sign(body), secret)).toBe(
      true,
    );
  });

  it('confere um valor fixo, calculado com openssl', () => {
    const fixed =
      't=1798459200000,sha256=48baafb36f8e8fd3a796f1c2f4cb8020b7d281dd64da01eaf6ef8a8314945926';
    expect(verifyWebhookSignature('{"a":1}', fixed, 'segredo')).toBe(true);
  });

  it('recusa assinatura feita com outro segredo', () => {
    expect(verifyWebhookSignature(body, sign(body, 'outro'), secret)).toBe(
      false,
    );
  });

  it('recusa corpo alterado', () => {
    const tampered = body.replace('João', 'Maria');
    expect(verifyWebhookSignature(tampered, sign(body), secret)).toBe(false);
  });

  it('recusa hora trocada para renovar um aviso antigo', () => {
    const old = sign(body, secret, NOW - 3_600_000);
    const renewed = old.replace(/^t=\d+/, `t=${NOW}`);
    expect(verifyWebhookSignature(body, renewed, secret)).toBe(false);
  });

  it.each([-1, 1])('aplica a janela de 5 minutos (sentido %i)', (side) => {
    const limit = NOW + side * DEFAULT_WEBHOOK_TOLERANCE_MS;
    expect(
      verifyWebhookSignature(body, sign(body, secret, limit), secret),
    ).toBe(true);
    expect(
      verifyWebhookSignature(body, sign(body, secret, limit + side), secret),
    ).toBe(false);
  });

  it('respeita a janela configurada', () => {
    const signature = sign(body, secret, NOW - 60_000);
    const check = (toleranceMs: number) =>
      verifyWebhookSignature(body, signature, secret, { toleranceMs });
    expect(check(59_999)).toBe(false);
    expect(check(60_000)).toBe(true);
  });

  it.each([NaN, Infinity, -1])('não aceita janela inválida: %p', (value) => {
    expect(() =>
      verifyWebhookSignature(body, sign(body), secret, { toleranceMs: value }),
    ).toThrow(RangeError);
  });

  it('recusa o formato antigo, sem hora', () => {
    const legacy = createHmac('sha256', secret).update(body).digest('hex');
    expect(verifyWebhookSignature(body, `sha256=${legacy}`, secret)).toBe(
      false,
    );
  });

  it.each([
    undefined,
    '',
    'lixo',
    `t=${NOW}`,
    `t=${NOW},sha256=abc`,
    `t=agora,sha256=${'a'.repeat(64)}`,
    `t=${NOW},sha256=${'z'.repeat(64)}`,
  ])('recusa cabeçalho ausente ou malformado: %p', (header) => {
    expect(verifyWebhookSignature(body, header, secret)).toBe(false);
  });

  it('recusa quando o segredo está vazio', () => {
    expect(verifyWebhookSignature(body, sign(body, ''), '')).toBe(false);
  });

  it.each([undefined, null, { event: 'bot_decision' }])(
    'explica o que falta quando o corpo não é cru: %p',
    (value) => {
      expect(() =>
        verifyWebhookSignature(
          value as unknown as undefined,
          sign(body),
          secret,
        ),
      ).toThrow(/corpo cru.*rawBody: true/);
    },
  );
});
