import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaymentRecord } from './payment-record.entity';
import { PaymentController } from './payment.controller';
import { PaymentService } from './payment.service';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [ConfigModule, UsersModule, TypeOrmModule.forFeature([PaymentRecord])],
  controllers: [PaymentController],
  providers: [PaymentService],
})
export class PaymentModule {}
