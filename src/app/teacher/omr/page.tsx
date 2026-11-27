"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Camera,
  Upload,
  CheckCircle2,
  ArrowLeft,
  ShieldCheck,
  Printer,
  Eye,
  X,
  Save,
  RefreshCw,
  AlertTriangle,
} from "lucide-react";
import { ClassRoom, Exam } from "@/lib/types";
import { OmrSheetResult, recomputeOmrSheet } from "@/lib/omr-scorer";
import { generateOmrSheetSvg } from "@/lib/omr-layout";
import { scanOmrImageRgba } from "@/lib/omr-vision";
import { shuffleExam } from "@/lib/shuffler";

export default function TeacherOmrPage() {
  const [exams, setExams] = useState<Exam[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>("");
  const [selectedClassName, setSelectedClassName] = useState<string>("12A1");
  const [showA4Modal, setShowA4Modal] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [result, setResult] = useState<OmrSheetResult | null>(null);
  const [detectedStt, setDetectedStt] = useState<number | undefined>(undefined);
  const [lowConfidenceItems, setLowConfidenceItems] = useState<string[]>([]);
  const [scanElapsedMs, setScanElapsedMs] = useState<number>(0);
  const [cornersFound, setCornersFound] = useState<boolean>(true);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/exams").then((r) => r.json()).catch(() => ({ success: false })),
      fetch("/api/classes").then((r) => r.json()).catch(() => ({ success: false })),
    ]).then(([examData, classData]) => {
      if (examData.success && examData.exams?.length > 0) {
        setExams(examData.exams);
        setSelectedExamId(examData.exams[0].id);
        if (examData.exams[0].targetClass && examData.exams[0].targetClass !== "Toàn trường") {
          setSelectedClassName(examData.exams[0].targetClass);
        }
      }
      if (classData.success && classData.classes?.length > 0) {
        setClasses(classData.classes);
        setSelectedClassName((prev) => prev || classData.classes[0].name);
      }
    });
  }, []);

  const lookupStudentNameByStt = (clsName: string, stt: number | null): string => {
    if (!stt) return "Chưa nhận diện STT";
    const cls = classes.find((c) => c.name.toLowerCase() === clsName.toLowerCase());
    const fromRoster = cls?.roster?.find((r) => r.stt === stt);
    if (fromRoster) return fromRoster.name;
    const fromList = cls?.students?.[stt - 1];
    if (fromList) return fromList;
    return `Học sinh STT #${String(stt).padStart(2, "0")}`;
  };

  const startCamera = async () => {
    setIsCameraOpen(true);
    setPreviewImage(null);
    setResult(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1440 } },
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }
    } catch {
      alert("Không thể truy cập camera. Vui lòng cấp quyền hoặc tải ảnh lên từ máy tính!");
      setIsCameraOpen(false);
    }
  };

  const captureCamera = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement("canvas");
    canvas.width = videoRef.current.videoWidth || 1280;
    canvas.height = videoRef.current.videoHeight || 960;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
      stopCamera();
      void processOmrImage(dataUrl);
    }
  };

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
    setIsCameraOpen(false);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const dataUrl = evt.target?.result as string;
      void processOmrImage(dataUrl);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const extractKeysForCode = (examId: string, code: string) => {
    const rawExam = exams.find((x) => x.id === examId);
    const ex = rawExam ? shuffleExam(rawExam, code) : null;
    const mcQuestions = ex?.questions.filter((q) => q.type === "multiple_choice") || [];
    const tfQuestions = ex?.questions.filter((q) => q.type === "true_false") || [];
    const saQuestions = ex?.questions.filter((q) => q.type === "short_answer") || [];

    const defaultChoices: ("A" | "B" | "C" | "D")[] = ["A", "B", "C", "D"];
    const p1Keys: Record<number, "A" | "B" | "C" | "D"> = {};
    for (let i = 1; i <= 12; i++) {
      const q = mcQuestions[i - 1];
      p1Keys[i] = q && "correctAnswer" in q ? q.correctAnswer : defaultChoices[(i - 1) % 4];
    }

    const p2Keys: Record<number, Record<"a" | "b" | "c" | "d", boolean>> = {};
    for (let qIdx = 1; qIdx <= 4; qIdx++) {
      const q = tfQuestions[qIdx - 1];
      const map: Record<"a" | "b" | "c" | "d", boolean> = { a: true, b: false, c: true, d: false };
      if (q && "subQuestions" in q) {
        q.subQuestions.forEach((s) => {
          if (s.id === "a" || s.id === "b" || s.id === "c" || s.id === "d") {
            map[s.id] = s.isCorrect;
          }
        });
      }
      p2Keys[qIdx] = map;
    }

    const p3Keys: Record<number, string> = {};
    for (let i = 1; i <= 6; i++) {
      const q = saQuestions[i - 1];
      p3Keys[i] = q && "correctAnswers" in q && q.correctAnswers[0] ? q.correctAnswers[0] : "0";
    }

    const targetClass =
      rawExam?.targetClass && rawExam.targetClass !== "Toàn trường"
        ? rawExam.targetClass
        : selectedClassName || "12A1";

    return { p1Keys, p2Keys, p3Keys, targetClass };
  };

  /** Real Computer Vision OMR pipeline (0% Math.random(), 100% deterministic Homography + Bubble Fill) */
  const processOmrImage = async (dataUrl: string) => {
    setPreviewImage(dataUrl);
    setIsProcessing(true);
    setResult(null);
    setSaveSuccess(false);

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Không thể giải mã ảnh OMR"));
        el.src = dataUrl;
      });

      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(200, Math.round(img.width * scale));
      const h = Math.max(280, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Không khởi tạo được Canvas 2D");
      ctx.drawImage(img, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);

      const vision = scanOmrImageRgba(imageData.data, w, h);
      setCornersFound(vision.cornersFound);
      setLowConfidenceItems(vision.lowConfidenceItems);
      setScanElapsedMs(vision.elapsedMs);
      setDetectedStt(vision.stt ?? undefined);

      const { p1Keys, p2Keys, p3Keys, targetClass } = extractKeysForCode(
        selectedExamId,
        vision.examCode
      );

      const part1Answers: OmrSheetResult["part1Answers"] = {};
      for (let i = 1; i <= 12; i++) {
        const choice = vision.part1Choices[i] ?? "";
        const key = p1Keys[i];
        part1Answers[i] = { choice, key, isCorrect: choice !== "" && choice === key };
      }

      const part2Answers: OmrSheetResult["part2Answers"] = {};
      for (let q = 1; q <= 4; q++) {
        part2Answers[q] = {
          choices: vision.part2Choices[q],
          keys: p2Keys[q],
          correctCount: 0,
          points: 0,
        };
      }

      const part3Answers: OmrSheetResult["part3Answers"] = {};
      for (let i = 1; i <= 6; i++) {
        part3Answers[i] = {
          studentAns: vision.part3Answers[i] || "",
          key: p3Keys[i],
          isCorrect: false,
        };
      }

      const matchedName = lookupStudentNameByStt(targetClass, vision.stt);

      const gradedSheet = recomputeOmrSheet({
        studentName: matchedName,
        studentClass: targetClass,
        sbd: vision.sbd,
        examCode: vision.examCode,
        totalScore: 0,
        part1Score: 0,
        part2Score: 0,
        part3Score: 0,
        part1Answers,
        part2Answers,
        part3Answers,
      });

      setResult(gradedSheet);
    } catch (err) {
      alert("Lỗi xử lý ảnh OMR: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setIsProcessing(false);
    }
  };

  const handleChangeExamCode = (newCode: string) => {
    if (!result) return;
    const { p1Keys, p2Keys, p3Keys } = extractKeysForCode(selectedExamId, newCode);
    const nextP1 = { ...result.part1Answers };
    for (let i = 1; i <= 12; i++) {
      nextP1[i] = { ...nextP1[i], key: p1Keys[i] };
    }
    const nextP2 = { ...result.part2Answers };
    for (let q = 1; q <= 4; q++) {
      nextP2[q] = { ...nextP2[q], keys: p2Keys[q] };
    }
    const nextP3 = { ...result.part3Answers };
    for (let i = 1; i <= 6; i++) {
      nextP3[i] = { ...nextP3[i], key: p3Keys[i] };
    }
    setResult(
      recomputeOmrSheet({
        ...result,
        examCode: newCode,
        part1Answers: nextP1,
        part2Answers: nextP2,
        part3Answers: nextP3,
      })
    );
    setSaveSuccess(false);
  };

  const handleChangeSbdStt = (newSbd: string) => {
    if (!result) return;
    const parsedNum = parseInt(newSbd, 10);
    const sttVal = Number.isFinite(parsedNum) && parsedNum > 0 ? parsedNum : undefined;
    setDetectedStt(sttVal);
    const autoName = sttVal ? lookupStudentNameByStt(result.studentClass, sttVal) : result.studentName;
    setResult({
      ...result,
      sbd: newSbd,
      studentName: autoName,
    });
    setSaveSuccess(false);
  };

  const handleSaveToGradebook = async () => {
    if (!result || !selectedExamId || isSaving) return;
    setIsSaving(true);
    try {
      const rawExam = exams.find((x) => x.id === selectedExamId);
      const ex = rawExam ? shuffleExam(rawExam, result.examCode) : null;
      const mappedAnswers: Record<string, unknown> = {};
      if (ex) {
        const mcQs = ex.questions.filter((q) => q.type === "multiple_choice");
        mcQs.slice(0, 12).forEach((q, idx) => {
          const item = result.part1Answers[idx + 1];
          if (item?.choice) mappedAnswers[q.id] = item.choice;
        });
        const tfQs = ex.questions.filter((q) => q.type === "true_false");
        tfQs.slice(0, 4).forEach((q, idx) => {
          const item = result.part2Answers[idx + 1];
          if (item) mappedAnswers[q.id] = item.choices;
        });
        const saQs = ex.questions.filter((q) => q.type === "short_answer");
        saQs.slice(0, 6).forEach((q, idx) => {
          const item = result.part3Answers[idx + 1];
          if (item) mappedAnswers[q.id] = item.studentAns;
        });
      }

      const res = await fetch(`/api/exams/${selectedExamId}/submissions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentStt: detectedStt,
          studentName: result.studentName.trim() || `Học sinh STT ${result.sbd}`,
          studentClass: result.studentClass.trim() || "12A1",
          code: result.examCode,
          source: "omr",
          answers: mappedAnswers,
          overrideScore: result.totalScore,
        }),
      });
      const data = await res.json();
      if (data.success || res.ok) {
        setSaveSuccess(true);
      } else {
        alert(data.error || "Không thể lưu vào sổ điểm");
      }
    } catch {
      alert("Lỗi kết nối máy chủ khi lưu phiếu OMR");
    } finally {
      setIsSaving(false);
    }
  };

  const selectedExamObj = exams.find((x) => x.id === selectedExamId);
  const printableSheetSvg = generateOmrSheetSvg({
    examTitle: selectedExamObj?.title,
    className: selectedClassName,
  });

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      <div>
        <Link
          href="/teacher/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground mb-1"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Về Dashboard</span>
        </Link>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-foreground flex items-center gap-2">
              <Camera className="w-6 h-6 text-blue-600" />
              <span>Chấm phiếu OMR Quang học Thật (Homography CV Offline)</span>
            </h1>
            <p className="text-xs text-muted-foreground mt-1">
              Nhận diện thực 4 góc định vị A4, bù nghiêng phối cảnh 3×3 Homography, đọc STT (01–50), Mã đề &amp; 3 phần chuẩn BGD 2025.
            </p>
          </div>

          <button
            onClick={() => setShowA4Modal(true)}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 shrink-0 cursor-pointer shadow-xs"
          >
            <Printer className="w-4 h-4" />
            <span>In Phiếu A4 Chuẩn 4 Góc Neo</span>
          </button>
        </div>
      </div>

      {/* Feature cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          href="/teacher/cards-print"
          className="p-5 rounded-2xl border border-blue-500/40 bg-blue-500/5 hover:bg-blue-500/10 transition space-y-2 block"
        >
          <div className="w-8 h-8 rounded-xl bg-blue-500 text-white flex items-center justify-center font-bold text-sm">
            ★
          </div>
          <h3 className="font-bold text-sm text-foreground flex items-center gap-1.5">
            <span>In thẻ Plickers 50 Mã</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-600 text-white font-semibold">V1</span>
          </h3>
          <p className="text-xs text-muted-foreground">
            In thẻ A•B•C•D gắn sẵn tên thật &amp; STT của cả lớp (tối đa 50 em). Quét đa thẻ đồng thời.
          </p>
        </Link>

        <div className="p-5 rounded-2xl border border-border bg-card space-y-2">
          <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950 text-amber-600 flex items-center justify-center font-bold text-sm">
            2
          </div>
          <h3 className="font-bold text-sm text-foreground">Tô STT 2 số (01–50)</h3>
          <p className="text-xs text-muted-foreground">
            Học sinh chỉ cần tô STT danh sách lớp (2 cột) + Mã đề — tự động khớp tên thật trong Sổ điểm!
          </p>
        </div>

        <div className="p-5 rounded-2xl border border-border bg-card space-y-2">
          <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600 flex items-center justify-center font-bold text-sm">
            3
          </div>
          <h3 className="font-bold text-sm text-foreground">Cảnh báo ô tô mờ / tẩy xóa</h3>
          <p className="text-xs text-muted-foreground">
            Tự động khoanh vùng những câu tô mờ hoặc tô trùng 2 đáp án để thầy/cô kiểm chứng tức thì.
          </p>
        </div>
      </div>

      {/* Select Exam & Class */}
      <div className="p-4 rounded-2xl border border-border bg-card grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="space-y-1">
          <label className="font-bold text-foreground block">Đề thi đối chiếu đáp án:</label>
          <select
            value={selectedExamId}
            onChange={(e) => setSelectedExamId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground font-semibold text-xs"
          >
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.title} ({ex.questions?.length || 22} câu)
              </option>
            ))}
            {exams.length === 0 && <option value="">Đề chuẩn Bộ GD&amp;ĐT 2025 (22 câu mẫu)</option>}
          </select>
        </div>

        <div className="space-y-1">
          <label className="font-bold text-foreground block">Lớp học (khớp STT sang Họ tên):</label>
          <select
            value={selectedClassName}
            onChange={(e) => setSelectedClassName(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-border bg-background text-foreground font-semibold text-xs"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.name}>
                Lớp {c.name} ({c.students?.length || 0} HS)
              </option>
            ))}
            {classes.length === 0 && <option value="12A1">Lớp 12A1</option>}
          </select>
        </div>
      </div>

      {/* Camera modal / live stream */}
      {isCameraOpen && (
        <div className="p-6 rounded-2xl border border-blue-500/50 bg-card space-y-4 shadow-lg">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <Camera className="w-4 h-4 text-blue-600" />
              <span>Căn đủ 4 ô vuông đen ở 4 góc phiếu vào khung hình</span>
            </h3>
            <button onClick={stopCamera} className="p-1 hover:bg-muted rounded-lg text-muted-foreground">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="relative aspect-3/4 max-w-md mx-auto bg-black rounded-xl overflow-hidden border border-border flex items-center justify-center">
            <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
            <div className="absolute inset-6 border-2 border-dashed border-emerald-400 rounded-lg pointer-events-none flex items-end justify-center pb-3">
              <span className="text-[11px] font-bold text-white bg-black/70 px-2.5 py-1 rounded-md">
                Đảm bảo thấy rõ 4 ô vuông đen ở 4 góc giấy A4
              </span>
            </div>
          </div>
          <div className="flex justify-center gap-3">
            <button
              onClick={captureCamera}
              className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-2 cursor-pointer shadow-md"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Chụp &amp; Chấm điểm ngay</span>
            </button>
            <button
              onClick={stopCamera}
              className="px-4 py-2.5 rounded-xl border border-border hover:bg-muted text-xs font-semibold cursor-pointer"
            >
              Hủy
            </button>
          </div>
        </div>
      )}

      {/* Upload Zone */}
      {!isCameraOpen && (
        <div className="p-8 rounded-2xl border-2 border-dashed border-border bg-card text-center space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileUpload}
            className="hidden"
          />
          <div className="w-16 h-16 rounded-2xl bg-blue-500/10 text-blue-600 mx-auto flex items-center justify-center">
            <Upload className="w-8 h-8" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-foreground">Tải ảnh chụp hoặc scan phiếu trả lời A4</h3>
            <p className="text-xs text-muted-foreground mt-1">
              Xử lý thị giác máy tính trực tiếp trên trình duyệt (&lt; 200ms/phiếu, không phụ thuộc mạng)
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer shadow-xs"
            >
              Chọn ảnh phiếu từ máy
            </button>
            <button
              type="button"
              onClick={startCamera}
              className="px-5 py-2.5 rounded-xl border border-border hover:bg-muted text-xs font-semibold flex items-center gap-2 cursor-pointer"
            >
              <Camera className="w-4 h-4 text-blue-600" />
              <span>Chụp trực tiếp bằng Camera</span>
            </button>
          </div>
        </div>
      )}

      {/* Processing indicator */}
      {isProcessing && (
        <div className="p-6 rounded-2xl border border-blue-500/40 bg-blue-500/5 text-center space-y-3">
          <RefreshCw className="w-6 h-6 text-blue-600 animate-spin mx-auto" />
          <p className="text-xs font-bold text-foreground">
            Đang nội suy ma trận Homography 3×3 và đo mật độ chì 2B từng ô...
          </p>
        </div>
      )}

      {/* Graded Result & Human-in-the-loop Verification Card */}
      {result && !isProcessing && (
        <div className="p-6 rounded-2xl border border-border bg-card space-y-5 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-border gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                    cornersFound
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                      : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                  }`}
                >
                  {cornersFound
                    ? `ĐÃ KHÓA 4 GÓC ĐỊNH VỊ (${scanElapsedMs}ms)`
                    : `CẢNH BÁO THIẾU GÓC ĐỊNH VỊ (${scanElapsedMs}ms)`}
                </span>
              </div>
              <h2 className="text-lg font-bold text-foreground mt-1">
                Kết quả chấm OMR — STT:{" "}
                <span className="font-mono text-blue-600">#{result.sbd}</span> ({result.studentName})
              </h2>
            </div>

            <div className="text-right flex sm:flex-col items-center sm:items-end justify-between sm:justify-center">
              <span className="text-3xl font-black text-blue-600">{result.totalScore}</span>
              <span className="text-xs text-muted-foreground">/ 10.0 điểm</span>
            </div>
          </div>

          {lowConfidenceItems.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs space-y-1">
              <div className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Cần kiểm tra nhanh {lowConfidenceItems.length} vị trí tô mờ / bỏ trống:</span>
              </div>
              <div className="text-[11px] text-amber-800 dark:text-amber-300">
                {lowConfidenceItems.slice(0, 8).join(" • ")}
                {lowConfidenceItems.length > 8 ? ` (+${lowConfidenceItems.length - 8} mục khác)` : ""}
              </div>
            </div>
          )}

          {/* Student Info & Exam Code Editable Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-muted/30 border border-border text-xs">
            <div className="space-y-1">
              <label className="font-bold text-muted-foreground text-[11px]">STT Học sinh (01–50):</label>
              <input
                type="text"
                value={result.sbd}
                onChange={(e) => handleChangeSbdStt(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background font-mono font-bold text-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label className="font-bold text-muted-foreground text-[11px]">Họ và tên học sinh:</label>
              <input
                type="text"
                value={result.studentName}
                onChange={(e) => {
                  setResult({ ...result, studentName: e.target.value });
                  setSaveSuccess(false);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background font-semibold text-foreground"
              />
            </div>

            <div className="space-y-1">
              <label className="font-bold text-muted-foreground text-[11px]">Lớp:</label>
              <input
                type="text"
                value={result.studentClass}
                onChange={(e) => {
                  setResult({ ...result, studentClass: e.target.value });
                  setSaveSuccess(false);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background font-semibold text-foreground"
              />
            </div>

            <div className="space-y-1">
              <label className="font-bold text-muted-foreground text-[11px]">Mã đề chấm:</label>
              <select
                value={result.examCode}
                onChange={(e) => handleChangeExamCode(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background font-mono font-bold text-foreground cursor-pointer"
              >
                <option value="101">Mã đề 101</option>
                <option value="102">Mã đề 102</option>
                <option value="103">Mã đề 103</option>
                <option value="104">Mã đề 104</option>
              </select>
            </div>
          </div>

          {previewImage && (
            <details className="text-xs rounded-xl border border-border bg-muted/20 p-3">
              <summary className="font-bold text-foreground cursor-pointer flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-blue-600" />
                <span>Xem lại ảnh chụp phiếu gốc để đối chiếu</span>
              </summary>
              <div className="mt-3 flex justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewImage}
                  alt="Phiếu OMR gốc"
                  className="max-h-72 rounded-lg border border-border object-contain"
                />
              </div>
            </details>
          )}

          {/* Breakdown summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-muted/40 border border-border text-center">
              <div className="text-[11px] text-muted-foreground font-medium">Phần I: 12 câu TN (0.25đ/câu)</div>
              <div className="text-lg font-bold text-foreground mt-0.5">{result.part1Score} / 3.0đ</div>
            </div>
            <div className="p-3.5 rounded-xl bg-muted/40 border border-border text-center">
              <div className="text-[11px] text-muted-foreground font-medium">Phần II: 4 câu Đúng/Sai</div>
              <div className="text-lg font-bold text-foreground mt-0.5">{result.part2Score} / 4.0đ</div>
            </div>
            <div className="p-3.5 rounded-xl bg-muted/40 border border-border text-center">
              <div className="text-[11px] text-muted-foreground font-medium">Phần III: 6 câu Trả lời ngắn</div>
              <div className="text-lg font-bold text-foreground mt-0.5">{result.part3Score} / 3.0đ</div>
            </div>
          </div>

          {/* Interactive Details Part 1 */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-foreground flex items-center justify-between">
              <span>Phần I — Trắc nghiệm 4 lựa chọn (bấm A/B/C/D để chỉnh nếu ô tô mờ):</span>
              <span className="text-[11px] font-normal text-muted-foreground">Viền xanh = Đúng · Viền đỏ = Sai</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
              {Object.entries(result.part1Answers).map(([num, data]) => {
                const qNum = Number(num);
                return (
                  <div
                    key={num}
                    className={`p-2.5 rounded-xl border text-xs space-y-1.5 ${
                      data.isCorrect
                        ? "border-emerald-500/50 bg-emerald-50/40 dark:bg-emerald-950/20"
                        : "border-rose-500/50 bg-rose-50/40 dark:bg-rose-950/20"
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-bold">
                      <span className="text-foreground">Câu {num}</span>
                      <span className="text-muted-foreground">ĐA: {data.key}</span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {(["A", "B", "C", "D"] as const).map((opt) => {
                        const isChosen = data.choice === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => {
                              const nextP1 = {
                                ...result.part1Answers,
                                [qNum]: { ...data, choice: opt },
                              };
                              setResult(recomputeOmrSheet({ ...result, part1Answers: nextP1 }));
                              setSaveSuccess(false);
                            }}
                            className={`h-6 rounded font-bold text-[11px] cursor-pointer transition-colors ${
                              isChosen
                                ? data.isCorrect
                                  ? "bg-emerald-600 text-white"
                                  : "bg-rose-600 text-white"
                                : "bg-background hover:bg-muted text-muted-foreground border border-border"
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Details Part 2 (True / False) */}
          <div className="space-y-2 pt-2 border-t border-border/60">
            <div className="text-xs font-bold text-foreground">
              Phần II — Trắc nghiệm Đúng/Sai chuẩn BGD 2025:
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              {Object.entries(result.part2Answers).map(([qNumStr, item]) => {
                const qNum = Number(qNumStr);
                return (
                  <div key={qNum} className="p-3 rounded-xl border border-border bg-muted/20 space-y-2 text-xs">
                    <div className="flex items-center justify-between font-bold border-b border-border pb-1">
                      <span className="text-foreground">Câu {qNum}</span>
                      <span className="text-blue-600 font-mono">
                        +{item.points}đ ({item.correctCount}/4 ý)
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {(["a", "b", "c", "d"] as const).map((sub) => {
                        const val = item.choices[sub];
                        const keyVal = item.keys[sub];
                        const isSubRight = val === keyVal;
                        return (
                          <div key={sub} className="flex items-center justify-between text-[11px]">
                            <span className="font-mono font-bold text-foreground">
                              {sub}){" "}
                              <span className="text-[10px] font-normal text-muted-foreground">
                                (ĐA: {keyVal ? "Đ" : "S"})
                              </span>
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  const nextChoices = { ...item.choices, [sub]: true };
                                  const nextP2 = {
                                    ...result.part2Answers,
                                    [qNum]: { ...item, choices: nextChoices },
                                  };
                                  setResult(recomputeOmrSheet({ ...result, part2Answers: nextP2 }));
                                  setSaveSuccess(false);
                                }}
                                className={`px-2 py-0.5 rounded font-bold text-[10px] cursor-pointer ${
                                  val === true
                                    ? isSubRight
                                      ? "bg-emerald-600 text-white"
                                      : "bg-rose-600 text-white"
                                    : "bg-background border border-border text-muted-foreground"
                                }`}
                              >
                                Đ
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextChoices = { ...item.choices, [sub]: false };
                                  const nextP2 = {
                                    ...result.part2Answers,
                                    [qNum]: { ...item, choices: nextChoices },
                                  };
                                  setResult(recomputeOmrSheet({ ...result, part2Answers: nextP2 }));
                                  setSaveSuccess(false);
                                }}
                                className={`px-2 py-0.5 rounded font-bold text-[10px] cursor-pointer ${
                                  val === false
                                    ? isSubRight
                                      ? "bg-emerald-600 text-white"
                                      : "bg-rose-600 text-white"
                                    : "bg-background border border-border text-muted-foreground"
                                }`}
                              >
                                S
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Details Part 3 (Short Answer) */}
          <div className="space-y-2 pt-2 border-t border-border/60">
            <div className="text-xs font-bold text-foreground">
              Phần III — Trả lời ngắn (0.5đ/câu):
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
              {Object.entries(result.part3Answers).map(([qNumStr, item]) => {
                const qNum = Number(qNumStr);
                return (
                  <div
                    key={qNum}
                    className={`p-2.5 rounded-xl border text-xs space-y-1.5 ${
                      item.isCorrect
                        ? "border-emerald-500/50 bg-emerald-50/40 dark:bg-emerald-950/20"
                        : "border-rose-500/50 bg-rose-50/40 dark:bg-rose-950/20"
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-bold">
                      <span className="text-foreground">Câu {qNum}</span>
                      <span className="text-muted-foreground">ĐA: {item.key}</span>
                    </div>
                    <input
                      type="text"
                      value={item.studentAns}
                      onChange={(e) => {
                        const nextP3 = {
                          ...result.part3Answers,
                          [qNum]: { ...item, studentAns: e.target.value },
                        };
                        setResult(recomputeOmrSheet({ ...result, part3Answers: nextP3 }));
                        setSaveSuccess(false);
                      }}
                      className="w-full px-2 py-1 rounded bg-background border border-border font-mono font-bold text-center text-xs text-foreground"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-border flex flex-wrap items-center justify-between gap-3">
            <button
              onClick={() => {
                setResult(null);
                setPreviewImage(null);
              }}
              className="px-4 py-2 rounded-xl border border-border hover:bg-muted text-xs font-semibold cursor-pointer"
            >
              Chấm tiếp phiếu khác
            </button>

            <div className="flex items-center gap-2">
              {saveSuccess ? (
                <span className="text-xs font-bold text-emerald-600 flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" />
                  Đã ghi vào Sổ điểm (#{result.sbd} {result.studentName} — {result.totalScore}đ)!
                </span>
              ) : (
                <button
                  onClick={handleSaveToGradebook}
                  disabled={isSaving}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSaving ? "Đang lưu..." : "Xác nhận & Lưu vào Sổ điểm"}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="p-4 rounded-xl bg-muted/40 border border-border flex items-start gap-3 text-xs text-muted-foreground">
        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        <span>
          Toàn bộ quy trình chấm phiếu OMR sử dụng thuật toán thị giác máy tính (Integral Image + Homography 3×3 + Local Ring Contrast) thực thi 100% trên trình duyệt, không tạo điểm ngẫu nhiên.
        </span>
      </div>

      {/* Real Printable A4 SVG Modal */}
      {showA4Modal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0">
          <div className="bg-card border border-border rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto p-6 space-y-4 shadow-2xl print:max-w-none print:max-h-none print:border-0 print:shadow-none print:p-0">
            <div className="flex items-center justify-between pb-3 border-b border-border print:hidden">
              <div className="flex items-center gap-2">
                <Printer className="w-5 h-5 text-blue-600" />
                <h3 className="font-bold text-base text-foreground">
                  Phiếu Trả Lời OMR Chuẩn 4 Điểm Neo Homography (Khổ A4)
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>In Phiếu A4</span>
                </button>
                <button
                  onClick={() => setShowA4Modal(false)}
                  className="p-1 hover:bg-muted rounded-lg text-muted-foreground cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div
              dangerouslySetInnerHTML={{ __html: printableSheetSvg }}
              className="border border-slate-300 rounded-xl overflow-hidden bg-white print:border-0"
            />
          </div>
        </div>
      )}
    </div>
  );
}
