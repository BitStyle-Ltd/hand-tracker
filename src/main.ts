import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";

type Fingertip = { index: number; name: string; color: string; enabled: boolean };

const FINGERTIPS: Fingertip[] = [
  { index: 4, name: "thumb", color: "#ff3b3b", enabled: true },
  { index: 8, name: "index", color: "#ffb800", enabled: true },
  { index: 12, name: "middle", color: "#3bff6a", enabled: true },
  { index: 16, name: "ring", color: "#3b9dff", enabled: true },
  { index: 20, name: "pinky", color: "#c63bff", enabled: true },
];

// Keys 1–5 toggle the corresponding fingertip trail.
window.addEventListener("keydown", (e) => {
  const slot = "12345".indexOf(e.key);
  if (slot === -1) return;
  FINGERTIPS[slot].enabled = !FINGERTIPS[slot].enabled;
  updateToggleHint();
});

function updateToggleHint() {
  const hint = document.getElementById("toggles");
  if (!hint) return;
  hint.innerHTML = FINGERTIPS.map((f, i) => {
    const style = `color:${f.color};${f.enabled ? "" : "opacity:0.3;text-decoration:line-through;"}`;
    return `<span style="${style}">[${i + 1}] ${f.name}</span>`;
  }).join("  ");
}

const statusEl = document.getElementById("status") as HTMLParagraphElement;
const freezeStateEl = document.getElementById("freeze-state") as HTMLParagraphElement;
const video = document.getElementById("video") as HTMLVideoElement;
const videoCanvas = document.getElementById("video-canvas") as HTMLCanvasElement;
const frozenCanvas = document.getElementById("frozen-canvas") as HTMLCanvasElement;
const trailCanvas = document.getElementById("trail-canvas") as HTMLCanvasElement;
const videoCtx = videoCanvas.getContext("2d")!;
const frozenCtx = frozenCanvas.getContext("2d")!;
const trailCtx = trailCanvas.getContext("2d")!;

// When true, the trail layer fades each frame. When false, dots accumulate.
let fadingEnabled = true;

function updateFreezeHint() {
  freezeStateEl.textContent = fadingEnabled
    ? "Trail: fading (press Space to freeze)"
    : "Trail: FROZEN — dots are accumulating (press Space to keep this trail and resume fading)";
}

window.addEventListener("keydown", (e) => {
  if (e.key === "c" || e.key === "C") {
    // Wipe both the fading trail and the frozen permanent trail.
    trailCtx.clearRect(0, 0, trailCanvas.width, trailCanvas.height);
    frozenCtx.clearRect(0, 0, frozenCanvas.width, frozenCanvas.height);
    return;
  }
  if (e.code !== "Space") return;
  e.preventDefault();
  if (fadingEnabled) {
    // Switching OFF: just stop fading. New dots will accumulate on the trail layer.
    fadingEnabled = false;
  } else {
    // Switching ON: stamp whatever's on the trail layer onto the frozen layer
    // so it persists forever, then clear the trail layer so fresh dots fade from scratch.
    frozenCtx.drawImage(trailCanvas, 0, 0);
    trailCtx.clearRect(0, 0, trailCanvas.width, trailCanvas.height);
    fadingEnabled = true;
  }
  updateFreezeHint();
});

function setStatus(msg: string) {
  statusEl.textContent = msg;
}

async function setupCamera(): Promise<void> {
  setStatus("Requesting camera access…");
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
    audio: false,
  });
  video.srcObject = stream;
  await new Promise<void>((resolve) => {
    video.onloadedmetadata = () => {
      video.play();
      resolve();
    };
  });
}

function sizeCanvases() {
  const w = video.videoWidth;
  const h = video.videoHeight;
  videoCanvas.width = w;
  videoCanvas.height = h;
  frozenCanvas.width = w;
  frozenCanvas.height = h;
  trailCanvas.width = w;
  trailCanvas.height = h;
}

async function createHandLandmarker(): Promise<HandLandmarker> {
  setStatus("Loading hand-tracking model…");
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm",
  );
  return HandLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
      delegate: "GPU",
    },
    runningMode: "VIDEO",
    numHands: 2,
  });
}

function fadeTrail() {
  // Knock down trail-layer alpha each frame so old dots fade out.
  trailCtx.save();
  trailCtx.globalCompositeOperation = "destination-out";
  trailCtx.fillStyle = "rgba(0, 0, 0, 0.08)";
  trailCtx.fillRect(0, 0, trailCanvas.width, trailCanvas.height);
  trailCtx.restore();
}

function drawDot(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, radius: number) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.shadowBlur = 16;
  ctx.shadowColor = color;
  ctx.fill();
  ctx.shadowBlur = 0;
}

async function main() {
  try {
    await setupCamera();
    sizeCanvases();
    const handLandmarker = await createHandLandmarker();
    setStatus("Tracking. Wave a hand at the camera.");
    updateToggleHint();
    updateFreezeHint();

    let lastVideoTime = -1;

    const loop = () => {
      if (video.readyState >= 2) {
        videoCtx.drawImage(video, 0, 0, videoCanvas.width, videoCanvas.height);

        if (video.currentTime !== lastVideoTime) {
          lastVideoTime = video.currentTime;
          const result = handLandmarker.detectForVideo(video, performance.now());

          if (fadingEnabled) fadeTrail();

          if (result.landmarks) {
            for (const hand of result.landmarks) {
              for (const tip of FINGERTIPS) {
                if (!tip.enabled) continue;
                const lm = hand[tip.index];
                if (!lm) continue;
                const x = lm.x * trailCanvas.width;
                const y = lm.y * trailCanvas.height;
                drawDot(trailCtx, x, y, tip.color, 15);
                drawDot(videoCtx, x, y, tip.color, 20);
              }
            }
          }
        }
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    setStatus(`Error: ${(err as Error).message}`);
  }
}

main();
