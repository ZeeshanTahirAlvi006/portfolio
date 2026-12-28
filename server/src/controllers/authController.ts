import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Admin } from '../models/Admin';
import { env } from '../config/env';

// Generate constant-time DUMMY_HASH at module load time with same cost
const DUMMY_HASH = bcrypt.hashSync('dummy_password_constant_time', env.BCRYPT_COST);

export async function login(req: Request, res: Response): Promise<void> {
  const { username, password } = req.body;

  const admin = await Admin.findOne({ username });
  const hashToCompare = admin ? admin.passwordHash : DUMMY_HASH;

  const isMatch = await bcrypt.compare(password, hashToCompare);

  if (!admin || !isMatch) {
    res.status(401).json({ success: false, message: 'Invalid credentials' });
    return;
  }

  const payload = {
    sub: String(admin._id),
    username: admin.username,
  };

  const signOptions: jwt.SignOptions = {
    algorithm: 'HS256',
    expiresIn: env.JWT_EXPIRES_IN as unknown as jwt.SignOptions['expiresIn'],
    issuer: 'portfolio-api',
  };

  const token = jwt.sign(payload, env.JWT_SECRET, signOptions);

  const decoded = jwt.decode(token) as { exp?: number; iat?: number } | null;
  const expiresInSeconds =
    decoded && decoded.exp && decoded.iat ? decoded.exp - decoded.iat : 3600;

  res.status(200).json({
    success: true,
    token,
    tokenType: 'Bearer',
    expiresIn: expiresInSeconds,
  });
}

export function logout(_req: Request, res: Response): void {
  res.status(200).json({
    success: true,
    message: 'Logged out successfully. Please discard the token client-side.',
  });
}

export function verify(req: Request, res: Response): void {
  res.status(200).json({
    success: true,
    authenticated: true,
    username: req.admin?.username,
  });
}
