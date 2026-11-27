import { getSupabase, isUsingServiceRoleKey } from "../src/lib/supabase";

async function main() {
  console.log("=== KIỂM TRA CẤU HÌNH & KẾT NỐI SUPABASE ===");
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  console.log("1. Biến môi trường URL:", url ? `Đã cấu hình (${url.substring(0, 15)}...)` : "Chưa cấu hình (Trống)");
  console.log("2. Biến môi trường KEY:", key ? `Đã cấu hình (${key.substring(0, 10)}...)` : "Chưa cấu hình (Trống)");
  console.log("3. Quyền Service Role:", isUsingServiceRoleKey() ? "CÓ (Bảo mật tối đa, bypass RLS server)" : "KHÔNG");

  const supabase = getSupabase();
  if (!supabase) {
    console.log("\n=> KẾT LUẬN: Supabase Client hiện CHƯA ĐƯỢC KÍCH HOẠT do thiếu biến môi trường.");
    console.log("=> Trạng thái ứng dụng: Đang chạy ở chế độ LOCAL STORAGE / IN-MEMORY FALLBACK (Dữ liệu lưu tại thư mục data/ và bộ nhớ, hoạt động bình thường cho chế độ Offline/Demo).");
    return;
  }

  console.log("\n4. Đang thử ping kết nối Supabase...");
  try {
    const start = Date.now();
    const { count, error } = await supabase.from("exams").select("*", { count: "exact", head: true });
    const latency = Date.now() - start;
    if (error) {
      console.log(`❌ Lỗi kết nối / truy vấn Supabase (${latency}ms):`, error.message);
    } else {
      console.log(`✅ Kết nối Supabase THÀNH CÔNG! Độ trễ: ${latency}ms`);
      console.log(`   Số đề thi hiện tại trong DB: ${count ?? 0}`);
    }
  } catch (err: unknown) {
    console.log("❌ Ngoại lệ khi kết nối Supabase:", err);
  }
}

main();
