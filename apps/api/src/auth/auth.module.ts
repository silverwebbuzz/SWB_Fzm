import { Global, Module } from '@nestjs/common';
import { AccessService } from './access.service';
import { AuthController } from './auth.controller';
import { OidcService } from './oidc.service';
import { SessionService } from './session.service';

@Global()
@Module({
  controllers: [AuthController],
  providers: [OidcService, SessionService, AccessService],
  exports: [SessionService, AccessService],
})
export class AuthModule {}
