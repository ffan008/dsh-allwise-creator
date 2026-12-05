import type { ComponentType } from "react";
import type { CreatorWorkbenchService } from "./workbench.ts";

/** Slot registration surface available in DSH NEXT (>=2.0) clients. */
interface SlotsService {
  inject: (name: string, setup: () => () => void) => () => void;
  register: (descriptor: {
    name: string;
    id?: string;
    key?: string;
    label?: string | (() => string);
    order?: number;
  }, component: ComponentType<any>) => () => void;
}

interface CompatServices {
  get: (name: string) => unknown;
}

/** The DSH NEXT workbench service is absent; provide a no-op fallback that
 * keeps session-related actions safe without a native workbench session. */
function fallbackWorkbench(): CreatorWorkbenchService {
  let active = false;
  let session: string | undefined;
  const listeners = new Set<() => void>();
  const emit = () => { for (const listener of listeners) listener(); };
  return {
    register: () => {
      active = true;
      emit();
      return () => { active = false; session = undefined; emit(); };
    },
    subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    currentSession: () => session,
    ownsSession: (id) => session === id,
    isActive: () => active,
    ensureSession: async () => {
      // No native workbench service in DSH NEXT: session binding is
      // unavailable. The library, scripts, subtitles and covers still work.
      throw new Error("当前 DSH 版本不支持工作台会话绑定；可直接在对话中处理这一期内容。");
    },
  };
}

export interface WorkbenchCompat {
  service: CreatorWorkbenchService;
  dispose: () => void;
}

/**
 * Register the creator workbench across DSH versions.
 * - DSH Desktop 0.11: native desktopWorkbenches service (existing behaviour).
 * - DSH NEXT 2.x: sidebar.panellist + main slots, with a safe fallback service.
 */
export function registerWorkbenchCompat(
  ctx: CompatServices,
  options: {
    label: string;
    panel: ComponentType<any>;
    icon: ComponentType<any>;
    repository?: string;
    description?: string;
  },
): WorkbenchCompat {
  const native = ctx.get("desktopWorkbenches") as CreatorWorkbenchService | undefined;
  if (native !== undefined) {
    const stop = native.register({
      title: options.label,
      repository: options.repository ?? "",
      description: options.description ?? "",
      panelTitle: options.label,
      layout: { businessSide: "right", businessWidth: 0.7 },
    }, options.panel);
    return { service: native, dispose: stop };
  }

  const slots = ctx.get("slots") as SlotsService | undefined;
  const service = fallbackWorkbench();
  if (slots === undefined) return { service, dispose: () => undefined };

  const stopNav = slots.inject("sidebar.panellist", () => slots.register({
    name: "sidebar.panellist",
    id: "dsh-oil-creator",
    order: 15,
    label: options.label,
  }, options.icon));
  const stopPanel = slots.inject("main", () => slots.register({
    name: "main",
    key: "dsh-oil-creator",
  }, options.panel));
  const stopService = service.register({
    title: options.label,
    repository: "",
    description: "",
    panelTitle: options.label,
    layout: { businessSide: "right", businessWidth: 0.7 },
  }, options.panel);

  return {
    service,
    dispose: () => { stopNav(); stopPanel(); stopService(); },
  };
}