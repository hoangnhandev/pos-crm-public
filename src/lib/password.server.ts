// Argon2id password hashing (OWASP params). @node-rs/argon2 chạy được cả node và bun,
// nên prod (Procfile = node) KHÔNG vỡ như Bun.password. Phase 01 NF2.
import { hash, verify, Algorithm } from "@node-rs/argon2";
import crypto from "node:crypto";

const ARGON2_OPTIONS = {
  algorithm: Algorithm.Argon2id,
  memoryCost: 65536, // 64 MB
  timeCost: 3,
  parallelism: 2,
} as const;

export const hashPassword = (password: string) => hash(password, ARGON2_OPTIONS);

export const verifyPassword = (password: string, hashed: string) => verify(hashed, password);

// So sánh chuỗi timing-safe (tránh user-enumeration).
export const timingSafeEqualStr = (a: string, b: string): boolean => {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};
