import { ModuleMetadata } from '@nestjs/common';

export interface LogosModuleOptions {
  apiKey: string;
  baseUrl: string;
  timeout?: number;
  /** Segredo do webhook. Sem ele, o `LogosWebhookGuard` não confere nada. */
  webhookSecret?: string;
  /** Idade máxima, em ms, aceita pelo `LogosWebhookGuard`. Padrão: 5 minutos. */
  webhookToleranceMs?: number;
}

export interface LogosModuleAsyncOptions
  extends Pick<ModuleMetadata, 'imports'> {
  useFactory: (
    ...args: any[]
  ) => Promise<LogosModuleOptions> | LogosModuleOptions;
  inject?: any[];
}
