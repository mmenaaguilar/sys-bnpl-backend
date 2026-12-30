import { Module } from '@nestjs/common';
import { persisted } from '../../infrastructure/adapters/persistence.js';
import { environment } from '../../config/environment.js';
import { SecretCipher } from '../../infrastructure/adapters/crypto/secret-cipher.js';
import { MemoryUnitOfWork } from '../../infrastructure/adapters/memory.unit-of-work.js';
import { PostgresDatabase } from '../../infrastructure/adapters/postgres/postgres.database.js';
import { AuthModule } from '../auth/index.js';
import { AccountingModule } from '../accounting/index.js';
import { AdminMerchantsController } from './adapters/http/admin-merchants.controller.js';
import { BusinessController } from './adapters/http/business.controller.js';
import { MerchantPostgresRepository } from './adapters/postgres/merchant-postgres.repository.js';
import { MerchantActivityService } from './merchant-activity.service.js';
import { TeamController } from './adapters/http/team.controller.js';
import { TeamMemoryRepository } from './adapters/memory/team-memory.repository.js';
import { TeamPostgresRepository } from './adapters/postgres/team-postgres.repository.js';
import { TEAM_REPOSITORY } from './contracts/team-repository.interface.js';
import { MerchantTeamService } from './merchant-team.service.js';
import { MerchantAccountsService } from './merchant-accounts.service.js';
import { MerchantKeyAuthenticator } from './adapters/http/merchant-key.authenticator.js';
import { MerchantsListener } from './adapters/events/merchants.listener.js';
import { MerchantsController } from './adapters/http/merchants.controller.js';
import { MerchantsJobs } from './adapters/jobs/merchants.jobs.js';
import { readDemoMerchants } from './adapters/demo-merchants.js';
import { MerchantMemoryRepository } from './adapters/memory/merchant-memory.repository.js';
import { NoticeMemoryRepository } from './adapters/memory/notice-memory.repository.js';
import { OrderPostgresRepository } from './adapters/postgres/order-postgres.repository.js';
import { NoticePostgresRepository } from './adapters/postgres/notice-postgres.repository.js';
import { OrderMemoryRepository } from './adapters/memory/order-memory.repository.js';
import { MerchantWebhookSender } from './adapters/webhook/merchant-webhook.sender.js';
import { MERCHANT_REPOSITORY } from './contracts/merchant-repository.interface.js';
import { MERCHANT_WEBHOOK } from './contracts/merchant-webhook.interface.js';
import { NOTICE_REPOSITORY } from './contracts/notice-repository.interface.js';
import { ORDER_REPOSITORY } from './contracts/order-repository.interface.js';
import { MerchantsService } from './merchants.service.js';

@Module({
  imports: [AccountingModule, AuthModule],
  controllers: [
    MerchantsController,
    BusinessController,
    TeamController,
    AdminMerchantsController,
  ],
  providers: [
    MerchantsService,
    MerchantAccountsService,
    MerchantActivityService,
    MerchantTeamService,
    MerchantsJobs,
    MerchantKeyAuthenticator,
    MerchantsListener,
    {
      provide: MERCHANT_REPOSITORY,
      inject: [PostgresDatabase, MemoryUnitOfWork],
      useFactory: (
        database: PostgresDatabase | null,
        unitOfWork: MemoryUnitOfWork,
      ) => {
        const demo = readDemoMerchants();
        if (!database) return new MerchantMemoryRepository(unitOfWork, demo);
        const { encryptionKey } = environment;
        if (!encryptionKey) {
          throw new Error(
            'Falta ENCRYPTION_KEY: cifra las claves de las tiendas en PostgreSQL.',
          );
        }
        const cipher = new SecretCipher(encryptionKey);
        return new MerchantPostgresRepository(database, cipher, demo);
      },
    },
    persisted(TEAM_REPOSITORY, TeamMemoryRepository, TeamPostgresRepository),
    persisted(ORDER_REPOSITORY, OrderMemoryRepository, OrderPostgresRepository),
    persisted(
      NOTICE_REPOSITORY,
      NoticeMemoryRepository,
      NoticePostgresRepository,
    ),
    {
      provide: MERCHANT_WEBHOOK,
      useFactory: () =>
        new MerchantWebhookSender({ allowsLocal: environment.isLocal }),
    },
  ],
  exports: [MerchantsService],
})
export class MerchantsModule {}
