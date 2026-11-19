import { getGameRoom, RoomView, subscribeRoom, viewRoom } from "@/lib/game-store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ pin: string }> }
) {
  const { pin } = await params;
  const room = await getGameRoom(pin);
  if (!room) {
    return new Response("Phòng không tồn tại", { status: 404 });
  }

  const encoder = new TextEncoder();
  let unsub: (() => void) | undefined;
  let timer: NodeJS.Timeout | undefined;

  const stream = new ReadableStream({
    start(controller) {
      let lastFingerprint = "";
      const send = (view: RoomView) => {
        try {
          const fp = JSON.stringify({ ...view, serverNow: 0, remainingMs: 0 });
          if (fp === lastFingerprint) return;
          lastFingerprint = fp;
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(view)}\n\n`));
        } catch {
          // stream was cancelled
        }
      };

      // Initial push
      send(viewRoom(room));

      // Push on in-process state changes (player join, answer, teacher control)
      unsub = subscribeRoom(pin, (view) => send(view));

      // Heartbeat every 1.2s: drives timer expiration AND syncs cross-Lambda updates from Supabase/Redis
      timer = setInterval(async () => {
        const latest = await getGameRoom(pin);
        if (latest) send(viewRoom(latest));
      }, 1200);
    },
    cancel() {
      unsub?.();
      if (timer) clearInterval(timer);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
