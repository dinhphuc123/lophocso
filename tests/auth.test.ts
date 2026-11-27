import test from "node:test";
import assert from "node:assert/strict";
import { createToken, verifyToken, checkPassword, teacherPassword } from "../src/lib/auth";

test("auth: createToken produces a verifiable token and rejects tampering or bad password", async () => {
  const token = await createToken();
  assert.ok(token.length > 20);

  const valid = await verifyToken(token);
  assert.equal(valid, true);

  const tampered = token.slice(0, -3) + "xyz";
  assert.equal(await verifyToken(tampered), false);
  assert.equal(await verifyToken(""), false);
  assert.equal(await verifyToken("invalid.token"), false);

  assert.equal(checkPassword("wrong-pw"), false);
});

test("auth: blocks default password in production when TEACHER_PASSWORD is unset", () => {
  const prevEnv = process.env.NODE_ENV;
  const prevPw = process.env.TEACHER_PASSWORD;
  const prevAllow = process.env.ALLOW_DEFAULT_PASSWORD;
  try {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    delete process.env.TEACHER_PASSWORD;
    delete process.env.ALLOW_DEFAULT_PASSWORD;
    assert.equal(teacherPassword(), undefined);
    assert.equal(checkPassword("giaovien"), false);
  } finally {
    (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
    if (prevPw !== undefined) process.env.TEACHER_PASSWORD = prevPw;
    if (prevAllow !== undefined) process.env.ALLOW_DEFAULT_PASSWORD = prevAllow;
  }
});
