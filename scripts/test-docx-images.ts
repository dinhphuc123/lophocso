import fs from "node:fs";
import { parseDocxBuffer } from "../src/lib/docx-parser";

async function main() {
  const files = [
    "./public/mau_de_toan_7991.docx",
    "./tests/fixtures/de-mau-7991.docx",
    "./tests/fixtures/de-thong-ke-bai9.docx",
  ];

  for (const f of files) {
    if (!fs.existsSync(f)) continue;
    console.log(`\n=== Kiểm tra file: ${f} ===`);
    const buf = fs.readFileSync(f);
    const res = await parseDocxBuffer(buf);
    console.log(`- Tổng số câu hỏi bóc tách: ${res.questions.length}`);
    console.log(`- Số hình vẽ trích xuất được: ${res.imageCount}`);
    console.log(`- Số bảng biểu trích xuất được: ${res.tableCount}`);

    const withImgs = res.questions.filter(
      (q) => q.imageUrl || (q.imageUrls && q.imageUrls.length > 0)
    );
    console.log(`- Số câu hỏi có hình minh họa gắn kèm: ${withImgs.length}`);
    for (const q of withImgs) {
      console.log(`  + Câu ${q.id} (${q.type}):`);
      if (q.imageUrl) {
        const isDataUri = q.imageUrl.startsWith("data:");
        console.log(`    * imageUrl: ${isDataUri ? `Data URI (${q.imageUrl.slice(0, 30)}... độ dài ${q.imageUrl.length})` : q.imageUrl}`);
      }
      if (q.imageUrls && q.imageUrls.length > 0) {
        console.log(`    * imageUrls: ${q.imageUrls.length} ảnh`);
      }
    }
  }
}

main();
