import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
export const signAccess = user => jwt.sign(
  { sub: user._id.toString(), role: user.role, mustChangePassword: user.mustChangePassword },
  process.env.JWT_ACCESS_SECRET, { expiresIn: `${process.env.ACCESS_TOKEN_MINUTES || 10}m`, issuer: 'attendance-api' }
);
export const opaqueToken = () => crypto.randomBytes(48).toString('base64url');
export const tokenHash = token => crypto.createHash('sha256').update(token).digest('hex');
