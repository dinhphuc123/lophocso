import { describe, it } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { parseDocxBuffer } from "../src/lib/docx-parser";
import { parseExamText } from "../src/lib/parser";
import { mtefOleToLatex } from "../src/lib/mtef-to-latex";

async function makeMinimalDocx(documentXml: string, numberingXml?: string): Promise<Buffer> {
  const zip = new JSZip();
  zip.file("word/document.xml", documentXml);
  if (numberingXml) {
    zip.file("word/numbering.xml", numberingXml);
  }
  return zip.generateAsync({ type: "nodebuffer" });
}

describe("OLM & MathType .docx parser upgrades", () => {
  it("parses Word auto-numbered questions (<w:numPr> + numbering.xml) and resolves underline vs all-colored options", async () => {
    const numberingXml = `<?xml version="1.0" encoding="UTF-8"?>
      <w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:abstractNum w:abstractNumId="8">
          <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="Câu %1."/></w:lvl>
        </w:abstractNum>
        <w:num w:numId="6"><w:abstractNumId w:val="8"/></w:num>
      </w:numbering>`;

    const docXml = `<?xml version="1.0" encoding="UTF-8"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p>
            <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="6"/></w:numPr></w:pPr>
            <w:r><w:t>Giá trị của 1 + 1 bằng</w:t></w:r>
          </w:p>
          <w:p><w:r><w:rPr><w:color w:val="FF0000"/></w:rPr><w:t>A.</w:t></w:r><w:r><w:t> 1</w:t></w:r></w:p>
          <w:p><w:r><w:rPr><w:color w:val="FF0000"/><w:u w:val="single"/></w:rPr><w:t>B.</w:t></w:r><w:r><w:t> 2</w:t></w:r></w:p>
          <w:p><w:r><w:rPr><w:color w:val="FF0000"/></w:rPr><w:t>C.</w:t></w:r><w:r><w:t> 3</w:t></w:r></w:p>
          <w:p><w:r><w:rPr><w:color w:val="FF0000"/></w:rPr><w:t>D.</w:t></w:r><w:r><w:t> 4</w:t></w:r></w:p>
        </w:body>
      </w:document>`;

    const buf = await makeMinimalDocx(docXml, numberingXml);
    const res = await parseDocxBuffer(buf);
    assert.equal(res.questions.length, 1);
    const q = res.questions[0];
    assert.equal(q.type, "multiple_choice");
    if (q.type === "multiple_choice") {
      assert.equal(q.correctAnswer, "B");
      assert.deepEqual(q.options.map((o) => o.text), ["1", "2", "3", "4"]);
    }
  });

  it("parses OLM short-answer [[ value ]] syntax and hoists lone trailing figure from option D to stem", () => {
    const raw = [
      "Câu 1. Cho đồ thị như hình vẽ.",
      "A. 1",
      "<u>B.</u> 2",
      "C. 3",
      "D. 4 [HINH_ANH:data:image/png;base64,AAA]",
      "Câu 2. Tính độ lệch chuẩn của mẫu số liệu.",
      "Đáp số\u00a0: [[ 10,5 ]]",
    ].join("\n");

    const qs = parseExamText(raw);
    assert.equal(qs.length, 2);
    assert.equal(qs[0].type, "multiple_choice");
    assert.equal(qs[0].imageUrl, "data:image/png;base64,AAA");
    if (qs[0].type === "multiple_choice") {
      assert.equal(qs[0].options[3].text, "4");
    }

    assert.equal(qs[1].type, "short_answer");
    if (qs[1].type === "short_answer") {
      assert.ok(qs[1].correctAnswers.includes("10,5"));
      assert.equal(qs[1].text.includes("[["), false);
    }
  });

  it("returns empty string safely for non-CFBF / truncated OLE buffers", () => {
    assert.equal(mtefOleToLatex(new Uint8Array(0)), "");
    assert.equal(mtefOleToLatex(new Uint8Array([1, 2, 3, 4])), "");
  });
});
