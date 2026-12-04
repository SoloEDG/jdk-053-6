// 全链路测试：stub 浏览器 canvas API 后运行真实 synthetic.ts + reducer + engine。
import { buildDemoProject, DEMO_ERRORS } from '../src/demo/synthetic.ts';
import { projectReducer } from '../src/core/reducer.ts';
import { evaluateProject, evaluateRegion } from '../src/core/engine.ts';
import type { Frame } from '../src/core/types.ts';

// ---- 最小 canvas / ImageData stub ----
function makeContext() {
  return {
    drawImage() {}, putImageData() {}, createImageData(w: number, h: number) {
      return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    }, getImageData(w: number, h: number) {
      return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    },
  };
}
class CanvasStub {
  width = 0; height = 0;
  getContext() { return makeContext(); }
  toDataURL() { return 'data:image/webp;base64,'; }
}
class ImageDataStub {
  width: number; height: number; data: Uint8ClampedArray;
  constructor(w: number | { data: Uint8ClampedArray }, h?: number) {
    if (typeof w === 'object') { this.data = (w as any).data; this.width = (w as any).width; this.height = (w as any).height; }
    else { this.width = w as number; this.height = h!; this.data = new Uint8ClampedArray((w as number) * h! * 4); }
  }
}
(globalThis as any).HTMLCanvasElement = CanvasStub;
(globalThis as any).ImageData = ImageDataStub;
(globalThis as any).document = { createElement: () => new CanvasStub() };
// Node 22 已内置全局 crypto.randomUUID，无需 stub。

let pass = 0, fail = 0;
const check = (n: string, c: boolean, e = '') => { c ? (pass++, console.log('  ✓', n)) : (fail++, console.log('  ✗', n, e)); };

const project = buildDemoProject();
console.log('1) 合成项目结构');
check('两个波段', project.bands.length === 2);
check('每波段含 A/B 试片、暗场、共享空场、B 独立空场',
  project.bands.every(b => b.specimens.A && b.specimens.B && b.dark && b.flat && b.flatBIndependent));
check('默认共享空场模式', project.flatMode === 'shared');
check('默认 A/B 各一选区', project.regions.length === 2);
check('误差预算 εg=14, εr=2', DEMO_ERRORS.gainError === 14 && DEMO_ERRORS.readError === 2);

console.log('2) 共享空场判定');
const shared = evaluateProject(project);
check('产出两波段比较', shared.length === 2);
for (const c of shared) {
  check(`${c.bandLabel} 差值区间不跨零（可判定）`, c.deltaInterval.low > 0 === c.delta > 0 && c.deltaInterval.high < 0 === c.delta < 0);
  check(`${c.bandLabel} 标记共享`, c.sharedFlat === true);
}
check('550nm 判定 A 更高', shared[0].verdict === 'A_higher', shared[0].verdict);
check('650nm 判定 B 更高', shared[1].verdict === 'B_higher', shared[1].verdict);

console.log('3) 切到独立空场 → 联动变不可判定');
const independent = evaluateProject(projectReducer(project, { type: 'setFlatMode', mode: 'independent' }));
for (const c of independent) {
  check(`${c.bandLabel} 独立后差值区间跨零（不可判定）`,
    c.deltaInterval.low < 0 && c.deltaInterval.high > 0, JSON.stringify(c.deltaInterval));
  check(`${c.bandLabel} 标记独立`, c.sharedFlat === false);
  check(`${c.bandLabel} B 参考片切换为独立空场`, c.b.referenceName.includes('独立'));
}

console.log('4) 单独区间仍然重叠（两种模式下都重叠）');
for (const c of shared) {
  const overlap = c.a.interval.low < c.b.interval.high && c.b.interval.low < c.a.interval.high;
  check(`${c.bandLabel} A/B 单独透射区间重叠`, overlap);
}

console.log('5) 近暗场边角产生缺证像素');
{
  const band = project.bands[0];
  const corner = { x: 8, y: band.flat.height - 8 };
  const i = corner.y * band.flat.width + corner.x;
  const region: any = { id: 'z', mineral: 'A', bounds: { x: 0, y: band.flat.height - 40, width: 40, height: 40 } };
  const stats = evaluateRegion(region, band, 'shared');
  check('边角区域存在缺证（有效像素 < 总像素）', stats.validPixels < stats.totalPixels,
    `${stats.validPixels}/${stats.totalPixels}`);
  check('死角落单像素净参考极低', band.flat.gray[i] - band.dark.gray[i] < 20);
}

console.log('6) 替换一张空场后取样与覆盖联动');
{
  const band = project.bands[0];
  const darkFlat: Frame = {
    ...band.flat, id: 'dark-flat', name: '替换的近暗空场',
    gray: new Uint16Array(band.flat.width * band.flat.height).fill(band.dark.gray[0] + 3),
  };
  const replaced = projectReducer(project, { type: 'replaceFrame', bandId: band.id, role: 'flat', frame: darkFlat });
  const cmp = evaluateProject(replaced).find(c => c.bandId === band.id)!;
  check('替换共享空场后 A 选区失去有效像素', cmp.a.validPixels === 0 && cmp.a.interval.feasible === false);
  check('比较降级为不可判定', cmp.verdict === 'indeterminate');
}

console.log(`\n全链路结果: ${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);
