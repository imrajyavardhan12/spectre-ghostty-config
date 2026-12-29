import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfigValues } from '@/lib/store/config-store';
import { drawBackground, hasGlass, placePicture, resolveBackdropFilter, resolvePictureStyle } from './preview-background';
import { getSamplePicture } from './preview-picture';

vi.mock('./preview-picture', () => ({ getSamplePicture: vi.fn() }));

describe('resolvePictureStyle', () => {
  it('needs a path, which can be optional or in quotes', () => {
    for (const path of [undefined, null, '', '  ', '?', '""', '?""']) {
      expect(resolvePictureStyle({ 'background-image': path }), String(path)).toBeNull();
    }
    for (const path of ['~/a.png', '?~/a.png', '"~/a b.png"']) {
      expect(resolvePictureStyle({ 'background-image': path }), path).not.toBeNull();
    }
  });

  it('starts from the defaults of Ghostty, also for values it cannot read', () => {
    const defaults = { opacity: 1, position: 'center', fit: 'contain', repeats: false };
    const resolve = (config: ConfigValues) => resolvePictureStyle({ 'background-image': 'a.png', ...config });

    expect(resolve({})).toEqual(defaults);
    expect(resolve({
      'background-image-opacity': '', 'background-image-position': 'left', 'background-image-fit': 'fill',
      'background-image-repeat': 'maybe',
    })).toEqual(defaults);
    expect(resolve({
      'background-image-opacity': '1.5', 'background-image-position': 'top-left', 'background-image-fit': 'cover',
      'background-image-repeat': true,
    })).toEqual({ opacity: 1.5, position: 'top-left', fit: 'cover', repeats: true });
    expect(resolve({ 'background-image-opacity': -1 })?.opacity).toBe(0);
  });
});

describe('placePicture', () => {
  const place = (fit: string, position = 'center') => {
    const style = resolvePictureStyle({
      'background-image': 'a.png', 'background-image-fit': fit, 'background-image-position': position,
    })!;
    const { left, top, scaleX, scaleY } = placePicture({ width: 100, height: 50 }, { width: 400, height: 300 }, style);
    return [left, top, scaleX, scaleY];
  };

  it('fits the picture as asked', () => {
    expect(place('contain')).toEqual([0, 50, 4, 4]);
    expect(place('cover')).toEqual([-100, 0, 6, 6]);
    expect(place('stretch')).toEqual([0, 0, 4, 6]);
    expect(place('none')).toEqual([150, 125, 1, 1]);
  });

  it('puts what is left over, or too much, on the other side', () => {
    expect(place('none', 'top-left')).toEqual([0, 0, 1, 1]);
    expect(place('none', 'top-center')).toEqual([150, 0, 1, 1]);
    expect(place('none', 'center-right')).toEqual([300, 125, 1, 1]);
    expect(place('none', 'bottom-right')).toEqual([300, 250, 1, 1]);
    expect(place('cover', 'center-left')).toEqual([0, 0, 6, 6]);
    expect(place('cover', 'center-right')).toEqual([-200, 0, 6, 6]);
  });
});

describe('drawBackground', () => {
  const pattern = { setTransform: vi.fn() };
  beforeEach(() => {
    vi.mocked(getSamplePicture).mockReturnValue({ width: 100, height: 50 } as HTMLCanvasElement);
    vi.stubGlobal('DOMMatrix', class { constructor(public values: number[]) {} });
  });
  afterEach(() => vi.unstubAllGlobals());

  const draw = (alpha: number, config: ConfigValues | null) => {
    const fills: unknown[][] = [];
    const context = {
      globalAlpha: 1, fillStyle: '' as unknown, globalCompositeOperation: 'source-over',
      createPattern: vi.fn(() => pattern),
      fillRect() {
        fills.push([this.globalCompositeOperation, this.fillStyle === pattern ? 'picture' : this.fillStyle, this.globalAlpha]);
      },
    };
    const style = config && resolvePictureStyle({ 'background-image': 'a.png', ...config });
    drawBackground(
      context as unknown as CanvasRenderingContext2D, { width: 400, height: 300 }, { color: '#123456', alpha }, style
    );
    return { fills, context };
  };

  it('only has the color without a picture, or when the terminal has no background at all', () => {
    expect(draw(0.5, null).fills).toEqual([['source-over', '#123456', 0.5]]);
    expect(draw(0, {}).fills).toEqual([['source-over', '#123456', 0]]);
    vi.mocked(getSamplePicture).mockReturnValue(null);
    expect(draw(1, {}).fills).toHaveLength(1);
  });

  it('mixes the picture with the color by its opacity, which counts from that of the color', () => {
    const picture = (alpha: number, opacity: number) =>
      draw(alpha, { 'background-image-opacity': opacity }).fills.slice(1).map(([, , strength]) => strength);

    expect(draw(1, {}).fills.map(([mode, fill]) => [mode, fill])).toEqual([
      ['source-over', '#123456'], ['destination-out', 'picture'], ['lighter', 'picture'],
    ]);
    // How much of the color it covers, then how strong it is itself.
    expect(picture(1, 1)).toEqual([1, 1]);
    expect(picture(1, 0.25)).toEqual([0.25, 0.25]);
    expect(picture(0.5, 0.5)).toEqual([0.5, 0.25]);
    expect(picture(0.5, 1.5)).toEqual([1, 0.75]);
    expect(picture(0.5, 9)).toEqual([1, 1]);
    expect(draw(1, {}).context.globalCompositeOperation).toBe('source-over');
  });

  it('repeats the picture only when asked', () => {
    expect(draw(1, {}).context.createPattern).toHaveBeenCalledWith(expect.anything(), 'no-repeat');
    expect(draw(1, { 'background-image-repeat': 'true' }).context.createPattern).toHaveBeenCalledWith(expect.anything(), 'repeat');
    expect(pattern.setTransform).toHaveBeenLastCalledWith({ values: [4, 0, 0, 4, 0, 50] });
  });
});

describe('background-blur', () => {
  it.each([
    [undefined, null, null],
    ['false', null, null],
    [false, null, null],
    ['0', null, null],
    ['300', null, null],
    ['soft', null, null],
    // macOS blurs less than CSS does for the same number, and no more from 60 up.
    [true, 'blur(7.5px)', 'blur(20px)'],
    ['5', 'blur(1.875px)', 'blur(20px)'],
    ['0x10', 'blur(6px)', 'blur(20px)'],
    ['60', 'blur(22.5px)', 'blur(20px)'],
    ['255', 'blur(22.5px)', 'blur(20px)'],
    ['macos-glass-regular', 'blur(16px) contrast(0.21) saturate(4.9) brightness(0.88)', 'blur(20px)'],
    ['macos-glass-clear', 'blur(1px) contrast(0.75) saturate(1.1) brightness(1.22)', 'blur(20px)'],
  ])('reads %s as %s on macOS and %s on Linux', (value, macos, linux) => {
    const config = { 'background-blur': value };
    expect([resolveBackdropFilter(config, 'macos', false), resolveBackdropFilter(config, 'linux', false)])
      .toEqual([macos, linux]);
  });

  it('has lighter regular glass in a light window, and the same clear glass', () => {
    const filter = (kind: string, isLight: boolean) => resolveBackdropFilter({ 'background-blur': `macos-glass-${kind}` }, 'macos', isLight);
    expect(filter('regular', true)).toBe('blur(16px) contrast(0.27) saturate(2) brightness(1.6)');
    expect(filter('clear', true)).toBe(filter('clear', false));
  });

  it('is only glass on macOS', () => {
    const glass = { 'background-blur': 'macos-glass-regular' };
    expect([hasGlass(glass, 'macos'), hasGlass(glass, 'linux'), hasGlass({ 'background-blur': '20' }, 'macos')])
      .toEqual([true, false, false]);
  });
});
