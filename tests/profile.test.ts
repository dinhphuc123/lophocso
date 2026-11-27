import test from "node:test";
import assert from "node:assert/strict";
import {
  decryptSecret,
  encryptSecret,
  getTeacherProfile,
  hashPassword,
  hasCustomPassword,
  maskApiKey,
  updateTeacherProfile,
  verifyPasswordHash,
  verifyTeacherPassword,
} from "../src/lib/profile";

test("profile: default profile and update profile fields", async () => {
  const profile = await getTeacherProfile();
  assert.ok(profile.id === "default_teacher");

  await updateTeacherProfile({ name: "Thầy Hoàng", school: "THPT Chuyên" });
  const updated = await getTeacherProfile();
  assert.equal(updated.name, "Thầy Hoàng");
  assert.equal(updated.school, "THPT Chuyên");
});

test("profile: PBKDF2 password hashing, production default lock, and AES-GCM Gemini key encryption", async () => {
  const orig = await getTeacherProfile();

  await updateTeacherProfile({ passwordHash: undefined, geminiKeyCipher: undefined });
  assert.equal(await hasCustomPassword(), false);
  assert.equal(await verifyTeacherPassword("giaovien"), true);
  assert.equal(await verifyTeacherPassword("giáo viên"), true);

  // Production lock check when no passwordHash or TEACHER_PASSWORD exists
  const prevEnv = process.env.NODE_ENV;
  try {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    assert.equal(await verifyTeacherPassword("giaovien"), false);
  } finally {
    (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
  }

  // PBKDF2 hash format & random salt verification
  const newHash1 = await hashPassword("matkhau2026");
  const newHash2 = await hashPassword("matkhau2026");
  assert.ok(newHash1.startsWith("pbkdf2$100000$"));
  assert.notEqual(newHash1, newHash2, "Random salt must produce distinct PBKDF2 hashes");
  assert.equal(await verifyPasswordHash("matkhau2026", newHash1), true);
  assert.equal(await verifyPasswordHash("matkhau2026", newHash2), true);
  assert.equal(await verifyPasswordHash("wrong", newHash1), false);

  await updateTeacherProfile({ passwordHash: newHash1 });
  assert.equal(await hasCustomPassword(), true);
  assert.equal(await verifyTeacherPassword("matkhau2026"), true);
  assert.equal(await verifyTeacherPassword("sai-mat-khau"), false);
  assert.equal(await verifyTeacherPassword("giaovien"), false);

  // AES-256-GCM encryption & masking for Gemini API Key
  const rawKey = "AIzaSyTestKey1234567890XYZ";
  const cipher = await encryptSecret(rawKey);
  assert.ok(cipher.startsWith("aesgcm$"));
  assert.ok(!cipher.includes(rawKey));
  assert.equal(await decryptSecret(cipher), rawKey);
  assert.equal(maskApiKey(rawKey), "AIza••••0XYZ");

  await updateTeacherProfile({ passwordHash: orig.passwordHash, geminiKeyCipher: orig.geminiKeyCipher });
});
