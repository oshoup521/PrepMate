import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity()
export class InterviewSession {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  role: string;

  @Column()
  difficulty: string;

  @Column({ nullable: true })
  description: string;

  // Setup screen: 'fresher', 'junior' (1 to 3 years) or 'experienced' (3+ years).
  // Null for interviews started before the setup screen, or from a coach card.
  @Column({ type: 'varchar', length: 20, nullable: true })
  experienceLevel: string | null;

  // Optional text the candidate pasted on the setup screen, used to tailor
  // questions and grading. Never shown to anyone else.
  @Column({ type: 'text', nullable: true })
  jobDescription: string | null;

  @Column({ type: 'text', nullable: true })
  resumeText: string | null;

  @Column('json', { default: '[]' })
  questions: any[];

  @Column('json', { default: '[]' })
  answers: any[];

  @Column('json', { default: '[]' })
  evaluations: any[];

  @Column('json', { nullable: true })
  summary: any;

  @Column({ default: 'active' })
  status: string; // 'active', 'in_progress', 'completed'

  @Column({ default: false })
  completed: boolean; // Keep for backward compatibility

  // True once this session has used one of the user's interview credits.
  // A credit is used when the first answer is saved, so an abandoned
  // session still counts and a session is never charged twice.
  @Column({ default: false })
  creditCharged: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column()
  userId: string;
}
