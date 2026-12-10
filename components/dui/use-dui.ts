"use client";

import { useEffect, useMemo, useState } from "react";
import type { ChatMessage } from "@/lib/ai/types";
import type { DuiComponentDefinition } from "@/lib/dui/types";
import {
  collectDuiDefinitions,
  collectDuiSurfaces,
  duiPartsSignature,
} from "@/lib/dui/history";
import { fetchDuiLibrary } from "@/lib/dui/client";

function mergeDefinitions(
  library: DuiComponentDefinition[],
  fromConversation: DuiComponentDefinition[],
) {
  const map = new Map<string, DuiComponentDefinition>();
  for (const definition of library) {
    map.set(definition.name.toLowerCase(), definition);
  }
  for (const definition of fromConversation) {
    const existing = map.get(definition.name.toLowerCase());
    if (!existing || existing.version <= definition.version) {
      map.set(definition.name.toLowerCase(), definition);
    }
  }
  return [...map.values()];
}

/**
 * Replays conversation surfaces and merges component definitions from the
 * library with definitions created during this conversation.
 */
export function useDui(messages: ChatMessage[], owner?: string) {
  const signature = duiPartsSignature(messages);

  const surfaces = useMemo(
    () => collectDuiSurfaces(messages),
    // Only DUI tool results change the replay; text deltas do not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [signature],
  );
  const conversationDefinitions = useMemo(
    () => collectDuiDefinitions(messages),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [signature],
  );

  const [library, setLibrary] = useState<DuiComponentDefinition[]>([]);
  useEffect(() => {
    let alive = true;
    fetchDuiLibrary(owner)
      .then((data) => {
        if (alive) setLibrary(data.definitions);
      })
      .catch(() => {
        // The library is optional; conversation definitions still work.
      });
    return () => {
      alive = false;
    };
  }, [owner]);

  const definitions = useMemo(
    () => mergeDefinitions(library, conversationDefinitions),
    [conversationDefinitions, library],
  );

  return { surfaces, definitions };
}
