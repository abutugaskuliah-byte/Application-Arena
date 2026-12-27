/** Deteksi wajah lokal memakai FaceDetector bawaan browser (bila tersedia). */

export interface FaceBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface FaceDetectorLike {
  detect(source: CanvasImageSource): Promise<Array<{ boundingBox: FaceBox }>>;
}

type FaceDetectorCtor = new (options?: { fastMode?: boolean; maxDetectedFaces?: number }) => FaceDetectorLike;

export function faceDetectionAvailable(): boolean {
  return typeof (window as unknown as { FaceDetector?: FaceDetectorCtor }).FaceDetector === 'function';
}

export async function detectFace(photo: { src: CanvasImageSource; width: number; height: number }): Promise<FaceBox | null> {
  const Ctor = (window as unknown as { FaceDetector?: FaceDetectorCtor }).FaceDetector;
  if (!Ctor) return null;
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 640 / Math.max(photo.width, photo.height));
    canvas.width = Math.round(photo.width * scale);
    canvas.height = Math.round(photo.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(photo.src, 0, 0, canvas.width, canvas.height);
    const detector = new Ctor({ fastMode: true, maxDetectedFaces: 1 });
    const faces = await detector.detect(canvas);
    if (!faces.length) return null;
    const box = faces[0].boundingBox;
    return {
      x: box.x / canvas.width,
      y: box.y / canvas.height,
      width: box.width / canvas.width,
      height: box.height / canvas.height,
    };
  } catch {
    return null;
  }
}

/** Titik anchor kasar dari kotak wajah (tanpa landmark, jadi memakai proporsi). */
export function anchorPoint(box: FaceBox, anchor: string): { x: number; y: number } {
  switch (anchor) {
    case 'left_eye':
      return { x: box.x + box.width * 0.34, y: box.y + box.height * 0.4 };
    case 'right_eye':
      return { x: box.x + box.width * 0.66, y: box.y + box.height * 0.4 };
    case 'nose':
      return { x: box.x + box.width * 0.5, y: box.y + box.height * 0.55 };
    case 'mouth':
      return { x: box.x + box.width * 0.5, y: box.y + box.height * 0.72 };
    case 'forehead':
      return { x: box.x + box.width * 0.5, y: box.y + box.height * 0.18 };
    case 'head':
      return { x: box.x + box.width * 0.5, y: box.y + box.height * 0.05 };
    default:
      return { x: box.x + box.width * 0.5, y: box.y + box.height * 0.5 };
  }
}
