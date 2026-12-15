import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, Index } from 'typeorm';

/**
 * One row per Razorpay order that has been turned into credits.
 * The unique order id is what stops the same payment being counted twice.
 */
@Entity()
export class PaymentRecord {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column()
  razorpayOrderId: string;

  @Column()
  razorpayPaymentId: string;

  @Column()
  userId: string;

  @Column()
  sessions: number;

  @Column()
  amountPaise: number;

  @CreateDateColumn()
  createdAt: Date;
}
