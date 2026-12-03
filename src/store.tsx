import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  ReactNode,
} from 'react';
import { AppData, Direction, HoldColor, HoldSpec, HoldType, Placement, Route } from './types';
import { createSeedData } from './data/seed';
import { checkPlacement, PlacementCheck } from './rules';

const STORAGE_KEY = 'boulder-setter-data-v1';

export function uid(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rand}`;
}

function loadData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppData;
      if (parsed && Array.isArray(parsed.walls) && Array.isArray(parsed.holdSpecs)) {
        return { ...createSeedData(), ...parsed };
      }
    }
  } catch {
    // 数据损坏时回退到演示数据
  }
  return createSeedData();
}

export interface NewSpecInput {
  color: HoldColor;
  type: HoldType;
  sizeMm: number;
  oriented: boolean;
  allowedDirections: Direction[];
  stock: number;
}

interface StoreValue {
  data: AppData;
  createRoute: (wallId: string, color: HoldColor) => Route;
  updateRoute: (routeId: string, patch: Partial<Pick<Route, 'name' | 'grade' | 'color' | 'note'>>) => void;
  deleteRoute: (routeId: string) => void;
  upsertPlacement: (routeId: string, placement: Placement) => PlacementCheck;
  removePlacement: (routeId: string, holeId: string) => void;
  setPlacementRole: (routeId: string, holeId: string, role: Placement['role']) => void;
  rotatePlacement: (routeId: string, holeId: string) => void;
  setStock: (specId: string, stock: number) => void;
  addSpec: (input: NewSpecInput) => HoldSpec;
  removeSpec: (specId: string) => { ok: boolean; error?: string };
  resetAll: () => void;
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(loadData);
  const dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // 配额超限时静默失败，不影响编辑
    }
  }, [data]);

  const mutate = useCallback((fn: (draft: AppData) => void) => {
    setData((prev) => {
      const draft: AppData = structuredClone(prev);
      fn(draft);
      return draft;
    });
  }, []);

  const createRoute = useCallback((wallId: string, color: HoldColor): Route => {
    const route: Route = {
      id: uid('route'),
      name: `新线路 ${dataRef.current.routes.length + 1}`,
      wallId,
      color,
      grade: 'V0',
      placements: [],
    };
    mutate((draft) => draft.routes.push(route));
    return route;
  }, [mutate]);

  const updateRoute = useCallback<StoreValue['updateRoute']>((routeId, patch) => {
    mutate((draft) => {
      const route = draft.routes.find((r) => r.id === routeId);
      if (route) Object.assign(route, patch);
    });
  }, [mutate]);

  const deleteRoute = useCallback((routeId: string) => {
    mutate((draft) => {
      draft.routes = draft.routes.filter((r) => r.id !== routeId);
    });
  }, [mutate]);

  const upsertPlacement = useCallback<StoreValue['upsertPlacement']>((routeId, placement) => {
    const current = dataRef.current;
    const route = current.routes.find((r) => r.id === routeId);
    const spec = current.holdSpecs.find((s) => s.id === placement.holdSpecId);
    if (!route || !spec) {
      return { ok: false, errors: ['线路或岩点不存在'], warnings: [] };
    }
    const check = checkPlacement(current, route, placement.holeId, spec, placement.direction);
    if (!check.ok) return check;

    mutate((draft) => {
      const r = draft.routes.find((x) => x.id === routeId)!;
      const idx = r.placements.findIndex((p) => p.holeId === placement.holeId);
      if (idx >= 0) r.placements[idx] = placement;
      else r.placements.push(placement);
    });
    return check;
  }, [mutate]);

  const removePlacement = useCallback((routeId: string, holeId: string) => {
    mutate((draft) => {
      const route = draft.routes.find((r) => r.id === routeId);
      if (route) route.placements = route.placements.filter((p) => p.holeId !== holeId);
    });
  }, [mutate]);

  const setPlacementRole = useCallback<StoreValue['setPlacementRole']>((routeId, holeId, role) => {
    mutate((draft) => {
      const route = draft.routes.find((r) => r.id === routeId);
      const p = route?.placements.find((x) => x.holeId === holeId);
      if (p) p.role = role;
    });
  }, [mutate]);

  const rotatePlacement = useCallback((routeId: string, holeId: string) => {
    mutate((draft) => {
      const route = draft.routes.find((r) => r.id === routeId);
      const p = route?.placements.find((x) => x.holeId === holeId);
      if (!p) return;
      const spec = draft.holdSpecs.find((s) => s.id === p.holdSpecId);
      if (!spec?.oriented) return;
      const options = spec.allowedDirections;
      const idx = options.indexOf(p.direction as Direction);
      p.direction = options[(idx + 1) % options.length];
    });
  }, [mutate]);

  const setStock = useCallback((specId: string, stock: number) => {
    mutate((draft) => {
      const spec = draft.holdSpecs.find((s) => s.id === specId);
      if (spec) spec.stock = Math.max(0, Math.floor(stock) || 0);
    });
  }, [mutate]);

  const addSpec = useCallback<StoreValue['addSpec']>((input) => {
    const spec: HoldSpec = {
      id: uid('hold'),
      sku: uid('SKU'),
      ...input,
      stock: Math.max(0, Math.floor(input.stock) || 0),
      allowedDirections: input.oriented ? input.allowedDirections : [],
    };
    mutate((draft) => draft.holdSpecs.push(spec));
    return spec;
  }, [mutate]);

  const removeSpec = useCallback<StoreValue['removeSpec']>((specId) => {
    const used = dataRef.current.routes.some((r) =>
      r.placements.some((p) => p.holdSpecId === specId),
    );
    if (used) return { ok: false, error: '该岩点正在线路中使用，不能删除' };
    mutate((draft) => {
      draft.holdSpecs = draft.holdSpecs.filter((s) => s.id !== specId);
    });
    return { ok: true };
  }, [mutate]);

  const resetAll = useCallback(() => {
    setData(createSeedData());
  }, []);

  const value = useMemo<StoreValue>(
    () => ({
      data,
      createRoute,
      updateRoute,
      deleteRoute,
      upsertPlacement,
      removePlacement,
      setPlacementRole,
      rotatePlacement,
      setStock,
      addSpec,
      removeSpec,
      resetAll,
    }),
    [data, createRoute, updateRoute, deleteRoute, upsertPlacement, removePlacement,
      setPlacementRole, rotatePlacement, setStock, addSpec, removeSpec, resetAll],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore 必须在 StoreProvider 内使用');
  return ctx;
}
