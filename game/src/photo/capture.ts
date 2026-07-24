// Caméra et prise de vue (spec photos-emails §2). L'aperçu vidéo est affiché en
// miroir (CSS scaleX(-1), effet selfie pour se cadrer) et la photo ENREGISTRÉE
// est miroir elle aussi, identique à ce qui a été vu à l'écran (retour test
// borne de William 24/07 : dans un photomaton on attend exactement ce qu'on a
// vu, pas l'inverse — abandon de l'ancienne convention « vrai sens » façon
// appareil photo).
// Le redimensionnement se fait À LA CAPTURE (canvas), jamais après coup :
// individuelles 512×512 (c'est un avatar), équipe 1280 px de large, JPEG 0.8
// → ~100-250 Ko par photo, envoyable sur un Wi-Fi de stand.

import type { PhotoKind } from './photoStore';

export interface CaptureSpec {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dw: number;
  dh: number;
}

export const AVATAR_SIZE = 512;
export const TEAM_WIDTH = 1280;
export const JPEG_QUALITY = 0.8;

/** Géométrie du recadrage — pur pour être testable sans canvas ni caméra. */
export function captureSpec(videoW: number, videoH: number, kind: PhotoKind): CaptureSpec {
  if (kind === 'team') {
    const dw = Math.min(TEAM_WIDTH, videoW);
    return { sx: 0, sy: 0, sw: videoW, sh: videoH, dw, dh: Math.round((videoH / videoW) * dw) };
  }
  const side = Math.min(videoW, videoH);
  const target = Math.min(AVATAR_SIZE, side);
  return {
    sx: Math.floor((videoW - side) / 2),
    sy: Math.floor((videoH - side) / 2),
    sw: side,
    sh: side,
    dw: target,
    dh: target,
  };
}

/** Ouvre la caméra frontale. null si refus/absence — l'appelant saute l'écran, jamais d'erreur visible. */
export async function openCamera(): Promise<MediaStream | null> {
  if (!navigator.mediaDevices?.getUserMedia) return null;
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1080 } },
      audio: false,
    });
  } catch {
    return null;
  }
}

export function closeCamera(stream: MediaStream | null): void {
  stream?.getTracks().forEach((t) => t.stop());
}

export async function takePhoto(video: HTMLVideoElement, kind: PhotoKind): Promise<Blob> {
  // Précondition : la vidéo doit avoir ses dimensions (loadedmetadata passé),
  // sinon la géométrie dégénère (NaN). L'appelant vérifie déjà videoWidth > 0 ;
  // ce rejet explicite couvre tout futur appelant qui l'oublierait.
  if (video.videoWidth === 0 || video.videoHeight === 0) {
    throw new Error('flux vidéo sans dimensions (métadonnées non chargées)');
  }
  const spec = captureSpec(video.videoWidth, video.videoHeight, kind);
  const canvas = document.createElement('canvas');
  canvas.width = spec.dw;
  canvas.height = spec.dh;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d indisponible');
  // La photo enregistrée est MIROIR, comme l'aperçu (retour test borne de William
  // 24/07 : dans un photomaton on attend exactement ce qu'on a vu à l'écran).
  ctx.translate(spec.dw, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, spec.sx, spec.sy, spec.sw, spec.sh, 0, 0, spec.dw, spec.dh);
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob a échoué'))), 'image/jpeg', JPEG_QUALITY);
  });
}
