import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { LOGOS_OPTIONS } from '../logos.constants';
import { LogosModuleOptions } from '../interfaces/logos-config.interface';
import { verifyWebhookSignature } from '../utils/verify-signature';

@Injectable()
export class LogosWebhookGuard implements CanActivate {
  constructor(
    @Inject(LOGOS_OPTIONS) private readonly options: LogosModuleOptions,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    if (!this.options.webhookSecret) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const signature = request.headers['x-webhook-signature'] as string;

    if (!signature) {
      throw new UnauthorizedException('Missing X-Webhook-Signature header');
    }

    const isValid = verifyWebhookSignature(
      this.getRawBody(request),
      signature,
      this.options.webhookSecret,
      { toleranceMs: this.options.webhookToleranceMs },
    );

    if (!isValid) {
      throw new UnauthorizedException('Invalid webhook signature');
    }

    return true;
  }

  /**
   * Nunca remonta o corpo com `JSON.stringify`: a ordem das chaves, os espaços
   * e os escapes podem mudar, e a assinatura certa seria recusada.
   */
  private getRawBody(request: {
    rawBody?: unknown;
    body?: unknown;
  }): string | Buffer {
    // `body` só serve quando a rota usa express.raw() ou express.text().
    for (const candidate of [request.rawBody, request.body]) {
      if (typeof candidate === 'string' || Buffer.isBuffer(candidate)) {
        return candidate;
      }
    }

    throw new InternalServerErrorException(
      'LogosWebhookGuard precisa do corpo cru da requisição e ele não está disponível. Ligue com NestFactory.create(AppModule, { rawBody: true }).',
    );
  }
}
