import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../../..');

async function readSource(relative: string): Promise<string> {
  return fs.readFile(path.join(ROOT, relative), 'utf8');
}

// React error #185 (maximum update depth exceeded) crashed production:
// SkeletonImage's inline ref callback called setState('loaded') with a
// fresh object on every render for cached (complete) images, looping
// render -> ref -> setState forever.
describe('react 185 render loop regression', () => {
  it('SkeletonImage bails out when the tracked state is unchanged', async () => {
    const source = await readSource('src/components/ui/SkeletonImage.tsx');
    expect(source).toContain('prev.src === src && prev.state === next ? prev');
    expect(source).toContain('const imgRef = useCallback');
    expect(source).not.toContain('ref={(node) => {');
  });

  it('PhotoCarousel reveals cached photos without looping', async () => {
    const source = await readSource('src/features/reports/components/PhotoCarousel.tsx');
    // Cached card photos can complete before onLoad attaches; without
    // the complete check they stayed under the skeleton forever.
    expect(source).toContain('if (node?.complete) markLoaded()');
    expect(source).toContain('prev.src === photo.src && prev.loaded ? prev');
    expect(source).toContain('const imgRef = useCallback');
    expect(source).not.toContain('ref={(node) => {');
  });

  it('ShareMenu does not set a fresh position object when unchanged', async () => {
    const source = await readSource('src/features/reports/components/ShareMenu.tsx');
    expect(source).toContain('prev.top === top && prev.left === left ? prev');
  });

  it('root error boundary never shows the raw error message', async () => {
    const source = await readSource('src/app/error.tsx');
    expect(source).not.toContain('error.message');
    expect(source).toContain('t.errors.genericBody');
  });
});
