import { createHmac, timingSafeEqual } from 'crypto';

/** Idade máxima aceita para o aviso, para os dois lados do relógio: 5 minutos. */
export const DEFAULT_WEBHOOK_TOLERANCE_MS = 5 * 60 * 1000;

/** Formato enviado pelo motor: `t=<hora em ms>,sha256=<hex de 64>`. */
const SIGNATURE_HEADER = /^t=(\d{1,16}),sha256=([0-9a-f]{64})$/;

export interface VerifyWebhookSignatureOptions {
  /** Diferença máxima, em ms, entre a hora assinada e a de agora. Padrão: 5 minutos. */
  toleranceMs?: number;
}

/**
 * Confere o cabeçalho `X-Webhook-Signature` de um aviso do Logos.
 *
 * O motor assina `HMAC-SHA256(segredo, "<t>.<corpo cru>")`. O formato antigo
 * (`sha256=<hex>`, sem hora) é recusado de propósito: ele não expira, então
 * um aviso capturado poderia ser reenviado para sempre.
 *
 * @param rawBody corpo exatamente como chegou, antes de virar objeto.
 * @returns `false` para assinatura ausente, malformada, errada ou vencida.
 * @throws TypeError se o corpo cru não foi passado; RangeError se a janela é inválida.
 */
export function verifyWebhookSignature(
  rawBody: string | Buffer | undefined,
  signature: string | string[] | undefined,
  secret: string,
  options: VerifyWebhookSignatureOptions = {},
): boolean {
  if (typeof rawBody !== 'string' && !Buffer.isBuffer(rawBody)) {
    throw new TypeError(
      'verifyWebhookSignature precisa do corpo cru (string ou Buffer), como chegou na requisição. No NestJS, use NestFactory.create(AppModule, { rawBody: true }) e passe request.rawBody.',
    );
  }

  const toleranceMs = options.toleranceMs ?? DEFAULT_WEBHOOK_TOLERANCE_MS;
  // NaN ou Infinity desligariam a proteção contra reenvio sem ninguém notar.
  if (!Number.isFinite(toleranceMs) || toleranceMs < 0) {
    throw new RangeError(
      `Janela da assinatura inválida: ${String(toleranceMs)}. Use um número de milissegundos maior ou igual a zero.`,
    );
  }

  if (typeof signature !== 'string' || !secret) return false;

  const match = SIGNATURE_HEADER.exec(signature);
  if (!match) return false;
  const [, timestamp, received] = match;

  if (Math.abs(Date.now() - Number(timestamp)) > toleranceMs) return false;

  const expected = createHmac('sha256', secret)
    .update(`${timestamp}.`)
    .update(rawBody)
    .digest();

  return timingSafeEqual(Buffer.from(received, 'hex'), expected);
}
