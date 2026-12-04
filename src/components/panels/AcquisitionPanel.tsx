import { useRef } from 'react';
import { ImagePlus, RefreshCw } from 'lucide-react';
import type { BandData, ErrorBudget, Frame, MineralId } from '../../core/types';
import { decodeGrayFrame } from '../../io/decodeFrame';

export type Role = 'dark' | 'flat' | 'flatB' | MineralId;

const ROLE_LABEL: Record<Role, string> = {
  dark: '关灯暗场',
  flat: '空场（共享参考）',
  flatB: '空场（B 独立）',
  A: '试片 A',
  B: '试片 B',
};

function FrameSlot({ band, role, frame, onReplace }: {
  band: BandData; role: Role; frame: Frame; onReplace: (bandId: string, role: Role, frame: Frame) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="frame-slot">
      <img src={frame.thumbnail} alt={frame.name} width={56} height={42} />
      <div className="frame-meta">
        <strong>{ROLE_LABEL[role]}</strong>
        <span className="frame-name" title={frame.name}>{frame.name}</span>
        <span className="mono dim">{frame.width}×{frame.height}</span>
      </div>
      <button type="button" className="icon-button" title={`替换${ROLE_LABEL[role]}`} onClick={() => input.current?.click()}>
        <RefreshCw size={14} />
      </button>
      <input
        ref={input} type="file" accept="image/*" hidden
        onChange={async event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          onReplace(band.id, role, await decodeGrayFrame(file, file.name));
        }}
      />
    </div>
  );
}

export function AcquisitionPanel({ band, flatMode, errors, onReplace, onErrors }: {
  band: BandData;
  flatMode: 'shared' | 'independent';
  errors: ErrorBudget;
  onReplace: (bandId: string, role: Role, frame: Frame) => void;
  onErrors: (bandId: string, errors: ErrorBudget) => void;
}) {
  const upload = useRef<HTMLInputElement>(null);
  return (
    <section className="panel">
      <h2>采集与参考</h2>
      <div className="frame-grid">
        <FrameSlot band={band} role="dark" frame={band.dark} onReplace={onReplace} />
        <FrameSlot band={band} role="flat" frame={band.flat} onReplace={onReplace} />
        {flatMode === 'independent' && band.flatBIndependent && (
          <FrameSlot band={band} role="flatB" frame={band.flatBIndependent} onReplace={onReplace} />
        )}
        <FrameSlot band={band} role="A" frame={band.specimens.A} onReplace={onReplace} />
        <FrameSlot band={band} role="B" frame={band.specimens.B} onReplace={onReplace} />
      </div>
      <button type="button" className="ghost-button" onClick={() => upload.current?.click()}>
        <ImagePlus size={14} /> 导入同曝光线性图（灰度解码）
      </button>
      <input ref={upload} type="file" accept="image/*" multiple hidden onChange={async event => {
        const files = Array.from(event.target.files ?? []);
        event.target.value = '';
        for (const file of files) {
          const role = inferRole(file.name);
          if (role) onReplace(band.id, role, await decodeGrayFrame(file, file.name));
        }
      }} />
      <p className="hint">文件名含 dark/暗场、flat/空场、A、B 时自动归类，也可用每行的替换按钮指定。</p>

      <fieldset className="error-budget">
        <legend>参考图误差界（8 位码值）</legend>
        <label>全幅增益误差 ε<sub>g</sub>
          <input
            type="number" min={0} max={64} step={0.5} value={errors.gainError}
            onChange={e => onErrors(band.id, { ...errors, gainError: clampNum(e.target.value, errors.gainError) })}
          />
        </label>
        <label>像素读数误差 ε<sub>r</sub>
          <input
            type="number" min={0} max={32} step={0.5} value={errors.readError}
            onChange={e => onErrors(band.id, { ...errors, readError: clampNum(e.target.value, errors.readError) })}
          />
        </label>
      </fieldset>
    </section>
  );
}

function clampNum(raw: string, fallback: number) {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function inferRole(name: string): Role | undefined {
  const lower = name.toLowerCase();
  if (lower.includes('dark') || name.includes('暗场')) return 'dark';
  if (lower.includes('flatb') || lower.includes('空场b')) return 'flatB';
  if (lower.includes('flat') || name.includes('空场')) return 'flat';
  if (/(^|[^a-z])b([^a-z]|$)/.test(lower) || name.includes('Ｂ')) return 'B';
  if (/(^|[^a-z])a([^a-z]|$)/.test(lower) || name.includes('Ａ')) return 'A';
  return undefined;
}
