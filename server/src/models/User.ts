import mongoose from 'mongoose';
import { z } from 'zod';

const emailFormat = z.email();

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    validate: {
      validator: (value: string) => emailFormat.safeParse(value).success,
      message: 'Enter a valid email address.',
    },
  },
  password: { type: String, required: true, select: false },
  role: { type: String, required: true, enum: ['fan', 'admin'], default: 'fan' },
}, { timestamps: true });

export default mongoose.model('User', userSchema);
