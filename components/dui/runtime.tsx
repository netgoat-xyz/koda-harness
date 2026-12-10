"use client";

import { createContext, useContext } from "react";
import type {
  DuiActionMap,
  DuiComponentDefinition,
  DuiDocument,
  DuiFormValue,
  DuiNode,
} from "@/lib/dui/types";

export type DuiDispatch = (
  actionId: string,
  values?: Record<string, DuiFormValue>,
  payload?: unknown,
  nodeId?: string,
) => void;

export type DuiRuntime = {
  surfaceId: string;
  document: DuiDocument;
  definitions: Map<string, DuiComponentDefinition>;
  data?: Record<string, unknown>;
  actions: DuiActionMap;
  dispatch: DuiDispatch;
  disabled: boolean;
};

export const DuiRuntimeContext = createContext<DuiRuntime | null>(null);

export function useDuiRuntime(): DuiRuntime {
  const runtime = useContext(DuiRuntimeContext);
  if (!runtime) {
    throw new Error("DUI components must render inside DuiSurface.");
  }
  return runtime;
}

export type DuiComponentProps = {
  props: Record<string, unknown>;
  children: React.ReactNode[];
  childNodes: DuiNode[];
  node: DuiNode;
  runtime: DuiRuntime;
};
