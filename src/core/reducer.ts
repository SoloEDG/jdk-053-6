import type { BandData, ErrorBudget, FlatMode, Frame, MineralId, Project, Region } from '../core/types';

export type ProjectAction =
  | { type: 'load'; project: Project }
  | { type: 'selectBand'; bandId: string }
  | { type: 'setFlatMode'; mode: FlatMode }
  | { type: 'replaceFrame'; bandId: string; role: 'dark' | 'flat' | 'flatB' | MineralId; frame: Frame }
  | { type: 'setErrors'; bandId: string; errors: ErrorBudget }
  | { type: 'addRegion'; region: Region }
  | { type: 'removeRegion'; regionId: string };

export function projectReducer(project: Project, action: ProjectAction): Project {
  switch (action.type) {
    case 'load':
      return action.project;
    case 'selectBand':
      return { ...project, activeBandId: action.bandId };
    case 'setFlatMode':
      return { ...project, flatMode: action.mode };
    case 'replaceFrame': {
      const bands = project.bands.map(band => {
        if (band.id !== action.bandId) return band;
        const next: BandData = { ...band };
        if (action.role === 'dark') next.dark = action.frame;
        else if (action.role === 'flat') next.flat = action.frame;
        else if (action.role === 'flatB') next.flatBIndependent = action.frame;
        else next.specimens = { ...band.specimens, [action.role]: action.frame };
        return next;
      });
      return { ...project, bands };
    }
    case 'setErrors':
      return {
        ...project,
        bands: project.bands.map(band => band.id === action.bandId ? { ...band, errors: action.errors } : band),
      };
    case 'addRegion': {
      const regions = project.regions.filter(r => r.mineral !== action.region.mineral);
      return { ...project, regions: [...regions, action.region] };
    }
    case 'removeRegion':
      return { ...project, regions: project.regions.filter(r => r.id !== action.regionId) };
    default:
      return project;
  }
}
