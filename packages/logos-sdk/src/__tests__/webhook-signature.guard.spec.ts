import {
  Controller,
  ExecutionContext,
  InternalServerErrorException,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHmac } from 'crypto';
import { LogosWebhookGuard } from '../guards/webhook-signature.guard';
import { LogosModuleOptions } from '../interfaces/logos-config.interface';
import { LogosModule } from '../logos.module';

const secret = 'my-webhook-secret';
// Espaços e escape que o JSON.stringify não devolveria iguais.
const raw = '{ "event": "bot_decision", "message": "Ol\\u00e1" }';

function sign(rawBody: string, timestamp = Date.now()): string {
  const hex = createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
  return `t=${timestamp},sha256=${hex}`;
}

function run(
  request: { headers?: object; rawBody?: unknown; body?: unknown },
  options: Partial<LogosModuleOptions> = {},
): boolean {
  const guard = new LogosWebhookGuard({
    apiKey: 'key',
    baseUrl: 'http://localhost',
    webhookSecret: secret,
    ...options,
  });
  return guard.canActivate({
    switchToHttp: () => ({ getRequest: () => ({ headers: {}, ...request }) }),
  } as unknown as ExecutionContext);
}

const signed = (value = sign(raw)) => ({ 'x-webhook-signature': value });

describe('LogosWebhookGuard', () => {
  it('confere pelo corpo cru, não pelo objeto', () => {
    expect(
      run({
        headers: signed(),
        rawBody: Buffer.from(raw),
        body: JSON.parse(raw),
      }),
    ).toBe(true);
  });

  it('aceita body que ainda está cru (express.raw ou express.text)', () => {
    expect(run({ headers: signed(), body: Buffer.from(raw) })).toBe(true);
    expect(run({ headers: signed(), body: raw })).toBe(true);
  });

  it('falha com mensagem clara quando só existe o objeto', () => {
    const call = () => run({ headers: signed(), body: JSON.parse(raw) });
    expect(call).toThrow(InternalServerErrorException);
    expect(call).toThrow(/corpo cru.*rawBody: true/);
  });

  it('recusa com 401 sem cabeçalho, corpo alterado ou aviso vencido', () => {
    const rawBody = Buffer.from(raw);
    const expired = signed(sign(raw, Date.now() - 6 * 60 * 1000));

    expect(() => run({ rawBody })).toThrow(UnauthorizedException);
    expect(() =>
      run({ headers: signed(), rawBody: Buffer.from(`${raw} `) }),
    ).toThrow(UnauthorizedException);
    expect(() => run({ headers: expired, rawBody })).toThrow(
      UnauthorizedException,
    );
    expect(
      run({ headers: expired, rawBody }, { webhookToleranceMs: 600_000 }),
    ).toBe(true);
  });

  it('não confere quando não há segredo configurado', () => {
    expect(run({}, { webhookSecret: undefined })).toBe(true);
  });

  describe('dentro de um módulo que usa o pacote', () => {
    @Controller('webhooks')
    class WebhookController {
      @Post('logos')
      @UseGuards(LogosWebhookGuard)
      handle(): void {}
    }

    const options = { apiKey: 'key', baseUrl: 'http://localhost' };

    it.each([
      ['forRoot', LogosModule.forRoot(options)],
      ['forRootAsync', LogosModule.forRootAsync({ useFactory: () => options })],
    ])('o guard encontra a configuração com %s', async (_name, logos) => {
      const app = await Test.createTestingModule({
        imports: [logos],
        controllers: [WebhookController],
      }).compile();

      expect(app.get(WebhookController)).toBeDefined();
      await app.close();
    });
  });
});
