import { describe, expect, it } from 'vitest';
import { captureSpec } from './capture';

describe('captureSpec', () => {
  it('individuelle : recadrage carré centré, réduit vers 512', () => {
    expect(captureSpec(1920, 1080, 'p0')).toEqual({ sx: 420, sy: 0, sw: 1080, sh: 1080, dw: 512, dh: 512 });
  });

  it('équipe : pleine image, réduite vers 1280 de large', () => {
    expect(captureSpec(1920, 1080, 'team')).toEqual({ sx: 0, sy: 0, sw: 1920, sh: 1080, dw: 1280, dh: 720 });
  });

  it('flux portrait : le carré se recadre verticalement', () => {
    expect(captureSpec(1080, 1920, 'p1')).toEqual({ sx: 0, sy: 420, sw: 1080, sh: 1080, dw: 512, dh: 512 });
  });

  it('flux plus petit que la cible : ne jamais agrandir', () => {
    expect(captureSpec(640, 480, 'p0')).toEqual({ sx: 80, sy: 0, sw: 480, sh: 480, dw: 480, dh: 480 });
    expect(captureSpec(640, 480, 'team')).toEqual({ sx: 0, sy: 0, sw: 640, sh: 480, dw: 640, dh: 480 });
  });
});
