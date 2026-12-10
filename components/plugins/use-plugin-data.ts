"use client";

import { useCallback, useEffect, useState } from "react";
import { toastManager } from "@/components/ui/toast";
import { apiRequest } from "@/lib/api";
import {
  createSkill as createSkillRequest,
  deleteSkill,
  fetchSkills,
  updateSkill,
} from "@/lib/skills/client";
import type {
  SkillIndexEntry,
  SkillListPayload,
} from "@/lib/skills/types";
import type { McpServer } from "@/lib/types";

export type McpToolPreview = {
  name: string;
  title?: string;
  description?: string;
  serverName?: string;
};

export type SkillDraft = {
  name: string;
  description: string;
  instructions: string;
  enabled: boolean;
};

/**
 * One source of truth for the skills directory: the workspace list, the
 * machine skills found on disk, and the enabled state the model sees.
 */
export function useSkillData() {
  const [payload, setPayload] = useState<SkillListPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (fresh = false) => {
    if (fresh) setRefreshing(true);
    try {
      const next = await fetchSkills(fresh);
      setPayload(next);
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not load skills.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    // The state update happens after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const toggle = useCallback(
    async (skill: SkillIndexEntry, enabled: boolean) => {
      setBusyId(skill.id);
      setPayload((current) =>
        current
          ? {
              ...current,
              skills: current.skills.map((item) =>
                item.id === skill.id ? { ...item, enabled } : item,
              ),
              appSkills: current.appSkills.map((item) =>
                item.id === skill.id ? { ...item, enabled } : item,
              ),
            }
          : current,
      );
      try {
        await updateSkill(skill.id, { enabled });
      } catch (cause) {
        setPayload((current) =>
          current
            ? {
                ...current,
                skills: current.skills.map((item) =>
                  item.id === skill.id
                    ? { ...item, enabled: skill.enabled }
                    : item,
                ),
                appSkills: current.appSkills.map((item) =>
                  item.id === skill.id
                    ? { ...item, enabled: skill.enabled }
                    : item,
                ),
              }
            : current,
        );
        toastManager.add({
          title: "Could not update the skill",
          description: cause instanceof Error ? cause.message : "Try again.",
          type: "error",
        });
      } finally {
        setBusyId(null);
      }
    },
    [],
  );

  const add = useCallback(
    async (draft: SkillDraft) => {
      const { skill } = await createSkillRequest(draft);
      await load();
      return skill;
    },
    [load],
  );

  const update = useCallback(
    async (id: string, draft: Partial<SkillDraft>) => {
      const result = await updateSkill(id, draft);
      await load();
      return result;
    },
    [load],
  );

  const remove = useCallback(
    async (id: string) => {
      await deleteSkill(id);
      await load();
    },
    [load],
  );

  return {
    payload,
    loading,
    refreshing,
    error,
    busyId,
    load,
    toggle,
    add,
    update,
    remove,
  };
}

export type SkillData = ReturnType<typeof useSkillData>;

/**
 * The MCP registry mirror: server records, live connection tests, and the
 * tool previews returned by the last successful connect.
 */
export function useMcpData() {
  const [servers, setServers] = useState<McpServer[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testedTools, setTestedTools] = useState<
    Record<string, McpToolPreview[]>
  >({});
  const [testErrors, setTestErrors] = useState<Record<string, string>>({});

  const load = useCallback(async (fresh = false) => {
    if (fresh) setRefreshing(true);
    try {
      const data = await apiRequest<{ servers: McpServer[] }>("/api/mcp");
      setServers(data.servers);
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not load MCP servers.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    // The state update happens after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const toggle = useCallback(async (server: McpServer, enabled: boolean) => {
    setServers((current) =>
      current.map((item) =>
        item.id === server.id ? { ...item, enabled } : item,
      ),
    );
    try {
      await apiRequest(`/api/mcp/${server.id}`, {
        method: "PATCH",
        body: JSON.stringify({ enabled }),
      });
    } catch (cause) {
      setServers((current) =>
        current.map((item) =>
          item.id === server.id ? { ...item, enabled: server.enabled } : item,
        ),
      );
      toastManager.add({
        title: "Could not update the server",
        description: cause instanceof Error ? cause.message : "Try again.",
        type: "error",
      });
    }
  }, []);

  const add = useCallback(
    async (input: Record<string, unknown>) => {
      const { server } = await apiRequest<{ server: McpServer }>("/api/mcp", {
        method: "POST",
        body: JSON.stringify(input),
      });
      await load();
      return server;
    },
    [load],
  );

  const remove = useCallback(
    async (server: McpServer) => {
      setServers((current) => current.filter((item) => item.id !== server.id));
      setTestedTools((current) => {
        const next = { ...current };
        delete next[server.id];
        return next;
      });
      try {
        await apiRequest(`/api/mcp/${server.id}`, { method: "DELETE" });
        toastManager.add({
          title: "MCP server removed",
          description: `${server.name} is no longer available to chats.`,
          type: "info",
        });
      } catch (cause) {
        await load();
        toastManager.add({
          title: "Could not remove the server",
          description: cause instanceof Error ? cause.message : "Try again.",
          type: "error",
        });
      }
    },
    [load],
  );

  const update = useCallback(
    async (server: McpServer, input: Record<string, unknown>) => {
      const data = await apiRequest<{ server: McpServer }>(
        `/api/mcp/${server.id}`,
        { method: "PATCH", body: JSON.stringify(input) },
      );
      setServers((current) =>
        current.map((item) =>
          item.id === data.server.id ? data.server : item,
        ),
      );
      setTestedTools((current) => {
        const next = { ...current };
        delete next[server.id];
        return next;
      });
      setTestErrors((current) => {
        const next = { ...current };
        delete next[server.id];
        return next;
      });
      return data.server;
    },
    [],
  );

  const test = useCallback(
    async (server: McpServer) => {
      setTestingId(server.id);
      try {
        const data = await apiRequest<{ tools: McpToolPreview[] }>(
          `/api/mcp/${server.id}`,
          { method: "POST" },
        );
        setTestedTools((current) => ({ ...current, [server.id]: data.tools }));
        setTestErrors((current) => {
          const next = { ...current };
          delete next[server.id];
          return next;
        });
        toastManager.add({
          title: `${server.name} is live`,
          description: `${data.tools.length} tool${
            data.tools.length === 1 ? "" : "s"
          } ready.`,
          type: "success",
        });
      } catch (cause) {
        const message =
          cause instanceof Error ? cause.message : "The connection failed.";
        setTestErrors((current) => ({ ...current, [server.id]: message }));
        setTestedTools((current) => {
          const next = { ...current };
          delete next[server.id];
          return next;
        });
      } finally {
        setTestingId(null);
        await load();
      }
    },
    [load],
  );

  const toolCount = servers.reduce(
    (total, server) => total + (server.toolCount ?? 0),
    0,
  );

  return {
    servers,
    loading,
    refreshing,
    error,
    testingId,
    testedTools,
    testErrors,
    toolCount,
    load,
    toggle,
    add,
    update,
    remove,
    test,
  };
}

export type McpData = ReturnType<typeof useMcpData>;

export type { SkillIndexEntry };
