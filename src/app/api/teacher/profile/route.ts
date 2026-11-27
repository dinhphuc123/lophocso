import { NextResponse } from "next/server";
import { teacherOnly } from "@/lib/auth";
import {
  decryptSecret,
  encryptSecret,
  getTeacherProfile,
  hashPassword,
  maskApiKey,
  updateTeacherProfile,
  verifyTeacherPassword,
} from "@/lib/profile";

export async function GET(req: Request) {
  const denied = await teacherOnly(req);
  if (denied) return denied;

  const profile = await getTeacherProfile();
  const decryptedGemini = await decryptSecret(profile.geminiKeyCipher);
  const envGemini = (process.env.GEMINI_API_KEY || "").trim();
  const activeKey = decryptedGemini || envGemini || undefined;

  return NextResponse.json({
    success: true,
    profile: {
      id: profile.id,
      name: profile.name,
      school: profile.school,
      subject: profile.subject,
      email: profile.email,
      hasGeminiKey: Boolean(activeKey),
      maskedGeminiKey: maskApiKey(activeKey),
      geminiKeySource: decryptedGemini ? "profile" : envGemini ? "env" : null,
      updatedAt: profile.updatedAt,
    },
  });
}

export async function POST(req: Request) {
  const denied = await teacherOnly(req);
  if (denied) return denied;

  try {
    const body = await req.json();
    const { name, school, subject, email, currentPassword, newPassword, geminiApiKey, clearGeminiKey } = body;

    const updates: Parameters<typeof updateTeacherProfile>[0] = {};

    if (typeof name === "string") updates.name = name.trim();
    if (typeof school === "string") updates.school = school.trim();
    if (typeof subject === "string") updates.subject = subject.trim();
    if (typeof email === "string") updates.email = email.trim();

    if (clearGeminiKey === true) {
      updates.geminiKeyCipher = undefined;
    } else if (typeof geminiApiKey === "string") {
      const cleanKey = geminiApiKey.trim();
      if (!cleanKey) {
        updates.geminiKeyCipher = undefined;
      } else {
        if (cleanKey.length < 16) {
          return NextResponse.json(
            { success: false, error: "Gemini API Key không hợp lệ (quá ngắn)" },
            { status: 400 }
          );
        }
        updates.geminiKeyCipher = await encryptSecret(cleanKey);
      }
    }

    if (newPassword) {
      if (!currentPassword) {
        return NextResponse.json(
          { success: false, error: "Vui lòng nhập mật khẩu hiện tại để đổi mật khẩu mới" },
          { status: 400 }
        );
      }

      const isValid = await verifyTeacherPassword(currentPassword);
      if (!isValid) {
        return NextResponse.json(
          { success: false, error: "Mật khẩu hiện tại không chính xác" },
          { status: 400 }
        );
      }

      if (typeof newPassword !== "string" || newPassword.length < 4) {
        return NextResponse.json(
          { success: false, error: "Mật khẩu mới phải có ít nhất 4 ký tự" },
          { status: 400 }
        );
      }

      updates.passwordHash = await hashPassword(newPassword);
    }

    const updated = await updateTeacherProfile(updates);
    const decryptedGemini = await decryptSecret(updated.geminiKeyCipher);
    const envGemini = (process.env.GEMINI_API_KEY || "").trim();
    const activeKey = decryptedGemini || envGemini || undefined;

    return NextResponse.json({
      success: true,
      message: newPassword
        ? "Đã cập nhật hồ sơ và đổi mật khẩu thành công"
        : geminiApiKey !== undefined || clearGeminiKey
        ? "Đã cập nhật cấu hình Gemini AI thành công"
        : "Đã cập nhật hồ sơ thành công",
      profile: {
        id: updated.id,
        name: updated.name,
        school: updated.school,
        subject: updated.subject,
        email: updated.email,
        hasGeminiKey: Boolean(activeKey),
        maskedGeminiKey: maskApiKey(activeKey),
        geminiKeySource: decryptedGemini ? "profile" : envGemini ? "env" : null,
        updatedAt: updated.updatedAt,
      },
    });
  } catch (err: unknown) {
    const error = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error }, { status: 500 });
  }
}
