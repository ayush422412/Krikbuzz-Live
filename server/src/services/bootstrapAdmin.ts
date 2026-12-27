import User from '../models/User.ts';
import { signupSchema } from '../validators/authValidator.ts';
import { hashPassword } from './authService.ts';

export async function bootstrapAdmin(env = process.env) {
  const dev = env.NODE_ENV === 'development';
  if (!dev && env.NODE_ENV !== 'production' && !env.ADMIN_EMAIL && !env.ADMIN_PASSWORD) return;
  const fallback = 'Admin@12345Live!';
  const input = signupSchema.safeParse({
    name: 'Krikbuzz Admin',
    email: env.ADMIN_EMAIL || (dev ? 'admin@krikbuzz.local' : undefined),
    password: env.ADMIN_PASSWORD || (dev ? fallback : undefined),
  });
  if (!input.success || !input.data.password.trim() || (!dev && input.data.password === fallback)) {
    throw new Error('Configure ADMIN_EMAIL and ADMIN_PASSWORD.');
  }
  const { email, password, name } = input.data;
  await User.init();
  const existing = await User.findOne({ email }).select('role');
  if (existing?.role === 'admin') return;
  if (existing) throw new Error('Admin email already belongs to a fan.');
  const account = await User.findOneAndUpdate({ email }, {
    $setOnInsert: { email, name, password: await hashPassword(password), role: 'admin' },
  }, { upsert: true, returnDocument: 'after', runValidators: true });
  if (account.role !== 'admin') throw new Error('Admin email already belongs to a fan.');
}
