"use client";

import { useState, useEffect, useRef, use } from "react";
import Link from "next/link";
import {
  Camera,
  ArrowLeft,
  Send,
  Users,
} from "lucide-react";
import { RoomView } from "@/lib/game-store";
import { detectCardsInFrame } from "@/lib/card-scanner";
import { ClassRoom } from "@/lib/types";
import { formatSttSbd } from "@/lib/roster";

export default function MobileScannerPage({ params }: { params: Promise<{ pin: string }> }) {
  const { pin } = use(params);

  const [room, setRoom] = useState<RoomView | null>(null);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [selectedClassName, setSelectedClassName] = useState<string>("");
  const [cameraActive, setCameraActive] = useState(false);
  const [scannedStudents, setScannedStudents] = useState<Record<number, "A" | "B" | "C" | "D">>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const fetchRoom = async () => {
    try {
      const res = await fetch(`/api/games/rooms/${pin}`);
      const data = await res.json();
      if (data.success && data.room) {
        setRoom(data.room);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchRoom();
    fetch("/api/classes")
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.classes) && d.classes.length > 0) {
          setClasses(d.classes);
          setSelectedClassName(d.classes[0].name);
        }
      })
      .catch(() => {});
    const interval = setInterval(fetchRoom, 2000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin]);

  const activeClass =
    classes.find(
      (c) => c.name.toLowerCase() === (room?.className || selectedClassName || "").toLowerCase()
    ) ||
    classes.find((c) => c.name === selectedClassName) ||
    null;

  const getStudentDisplayName = (stt: number): string => {
    const r = activeClass?.roster?.find((x) => x.stt === stt);
    if (r) return r.name;
    const byIdx = activeClass?.students?.[stt - 1];
    if (byIdx) return byIdx;
    return `HS ${formatSttSbd(stt)}`;
  };

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
        setCameraActive(true);
      }
    } catch {
      alert("Không thể mở camera điện thoại. Vui lòng cấp quyền truy cập Camera cho trình duyệt!");
    }
  };

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
      setCameraActive(false);
    }
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  // Multi-card optical scanner loop across full frame every 350ms
  useEffect(() => {
    if (!cameraActive) return;
    const timer = setInterval(() => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!vw || !vh) return;

      const targetW = 640;
      const targetH = Math.max(360, Math.round((vh / vw) * targetW));
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, vw, vh, 0, 0, targetW, targetH);
      const imgData = ctx.getImageData(0, 0, targetW, targetH);
      const hits = detectCardsInFrame(imgData.data, targetW, targetH);

      if (hits.length > 0) {
        setScannedStudents((prev) => {
          const next = { ...prev };
          for (const h of hits) {
            next[h.studentId] = h.choice;
          }
          return next;
        });
        const preview = hits
          .slice(0, 3)
          .map((h) => `#${formatSttSbd(h.studentId)}→${h.choice}`)
          .join(", ");
        setStatusMessage(`🎯 Vừa quét ${hits.length} thẻ cùng lúc: ${preview}`);
      }
    }, 350);

    return () => clearInterval(timer);
  }, [cameraActive]);

  const prevQIndex = useRef<number | null>(null);
  useEffect(() => {
    if (room && prevQIndex.current !== null && prevQIndex.current !== room.currentQuestionIndex) {
      setScannedStudents({});
      setStatusMessage(`Đã chuyển sang câu ${room.currentQuestionIndex + 1}. Đã làm mới danh sách quét.`);
    }
    if (room) {
      prevQIndex.current = room.currentQuestionIndex;
    }
  }, [room]);

  const sendAnswersToSlide = async () => {
    if (!room || Object.keys(scannedStudents).length === 0) return;
    setIsSubmitting(true);
    setStatusMessage("Đang đồng bộ kết quả cả lớp lên Tivi...");

    try {
      const entries = Object.entries(scannedStudents);
      const qIdx = room.currentQuestionIndex;

      await Promise.all(
        entries.map(async ([idStr, ans]) => {
          const studentStt = Number(idStr);
          const studentName = getStudentDisplayName(studentStt);
          const playerName = `#${formatSttSbd(studentStt)} ${studentName}`;
          const playerId = `card_p_${studentStt}`;

          await fetch(`/api/games/rooms/${pin}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "join",
              playerId,
              playerName,
              studentStt,
              className: activeClass?.name || room.className || "",
            }),
          });

          await fetch(`/api/games/rooms/${pin}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "answer",
              playerId,
              questionIndex: qIdx,
              answer: ans,
            }),
          });
        })
      );

      setStatusMessage(`✅ Đã đồng bộ ${entries.length} học sinh lên Tivi thành công!`);
      await fetchRoom();
    } catch {
      setStatusMessage("❌ Có lỗi khi gửi kết quả. Vui lòng thử lại!");
    } finally {
      setIsSubmitting(false);
      setTimeout(() => setStatusMessage(null), 3000);
    }
  };

  const totalRosterCount = activeClass?.students?.length || 0;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col max-w-lg mx-auto">
      <header className="p-4 bg-slate-900 border-b border-slate-800 flex items-center justify-between sticky top-0 z-30">
        <Link
          href={`/teacher/games/host/${pin}`}
          className="text-xs font-semibold text-slate-400 hover:text-white flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Về màn hình Host</span>
        </Link>
        <div className="flex items-center gap-2">
          {classes.length > 0 && (
            <select
              value={activeClass?.name || selectedClassName}
              onChange={(e) => setSelectedClassName(e.target.value)}
              className="px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.name}>
                  Lớp {c.name}
                </option>
              ))}
            </select>
          )}
          <span className="text-xs px-2.5 py-1 rounded-full bg-blue-900/60 text-blue-300 font-mono font-bold border border-blue-700">
            PIN: {pin}
          </span>
        </div>
      </header>

      <main className="flex-1 p-4 space-y-4 flex flex-col">
        <div className="p-3 bg-slate-900/80 rounded-2xl border border-slate-800 flex items-center justify-between text-xs">
          <div>
            <div className="text-slate-400 font-medium">Câu hỏi hiện tại:</div>
            <div className="text-sm font-bold text-white">
              Câu {(room?.currentQuestionIndex ?? 0) + 1} / {room?.totalQuestions || "?"}
            </div>
          </div>
          <div className="text-right">
            <div className="text-slate-400 font-medium">Đã quét / Sĩ số:</div>
            <div className="font-bold text-emerald-400">
              {Object.keys(scannedStudents).length}
              {totalRosterCount > 0 ? ` / ${totalRosterCount} HS` : " thẻ"}
            </div>
          </div>
        </div>

        {/* Camera Viewport */}
        <div className="relative aspect-4/3 w-full bg-black rounded-2xl overflow-hidden border-2 border-slate-800 flex items-center justify-center shadow-lg">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`w-full h-full object-cover ${cameraActive ? "block" : "hidden"}`}
          />
          <canvas ref={canvasRef} className="hidden" />

          {!cameraActive && (
            <div className="text-center p-6 space-y-3">
              <Camera className="w-12 h-12 text-slate-500 mx-auto" />
              <div className="text-xs text-slate-400">
                Quét đồng thời toàn bộ thẻ Plickers 1..50 trong khung hình camera
              </div>
              <button
                onClick={startCamera}
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md cursor-pointer transition"
              >
                Bật Camera Đa Thẻ (50 Mã)
              </button>
            </div>
          )}

          {cameraActive && (
            <>
              <div className="absolute inset-0 pointer-events-none border-2 border-dashed border-emerald-400/50 m-3 rounded-xl flex items-end justify-center pb-2">
                <span className="text-[10px] text-emerald-300 font-mono bg-black/70 px-2.5 py-0.5 rounded">
                  Đưa camera quét ngang qua lớp — nhận nhiều thẻ cùng lúc
                </span>
              </div>
              <div className="absolute top-3 left-3 bg-black/70 backdrop-blur-md px-2.5 py-1 rounded-full text-[11px] font-semibold text-emerald-400 flex items-center gap-1.5 border border-emerald-500/40">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>Multi-ArUco 50 Live</span>
              </div>
            </>
          )}
        </div>

        <button
          onClick={sendAnswersToSlide}
          disabled={isSubmitting || Object.keys(scannedStudents).length === 0}
          className="py-3 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 shadow cursor-pointer transition"
        >
          <Send className="w-4 h-4" />
          <span>Đồng bộ lên Tivi ({Object.keys(scannedStudents).length} học sinh)</span>
        </button>

        {statusMessage && (
          <div className="p-3 bg-blue-950/80 border border-blue-800 rounded-xl text-center text-xs text-blue-200 font-semibold">
            {statusMessage}
          </div>
        )}

        {/* Real-time Cards Detection Roster */}
        <div className="flex-1 bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-emerald-400" />
              <span>Danh sách đã nhận diện ({Object.keys(scannedStudents).length})</span>
            </h3>
            {Object.keys(scannedStudents).length > 0 && (
              <button
                onClick={() => setScannedStudents({})}
                className="text-[11px] text-slate-500 hover:text-slate-300 font-medium cursor-pointer"
              >
                Làm mới lượt quét
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto max-h-60 grid grid-cols-2 gap-2 pr-1">
            {Object.entries(scannedStudents).map(([idStr, ans]) => {
              const stt = Number(idStr);
              return (
                <div
                  key={idStr}
                  className="p-2 rounded-xl bg-slate-800/80 border border-slate-700 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="truncate">
                    <span className="font-mono font-bold text-blue-400">#{formatSttSbd(stt)}</span>{" "}
                    <span className="font-semibold text-slate-200">{getStudentDisplayName(stt)}</span>
                  </div>
                  <span
                    className={`w-6 h-6 rounded-lg font-bold flex items-center justify-center text-white shrink-0 ${
                      ans === "A"
                        ? "bg-red-600"
                        : ans === "B"
                        ? "bg-blue-600"
                        : ans === "C"
                        ? "bg-amber-600"
                        : "bg-emerald-600"
                    }`}
                  >
                    {ans}
                  </span>
                </div>
              );
            })}
            {Object.keys(scannedStudents).length === 0 && (
              <div className="col-span-2 text-center py-8 text-xs text-slate-500">
                Chưa có thẻ nào được quét. Giơ camera điện thoại hướng về phía học sinh.
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
