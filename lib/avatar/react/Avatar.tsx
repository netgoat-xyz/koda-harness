"use client";

import type { AvatarDefinition } from "../types";
import { renderAvatar, type RenderAvatarOptions } from "../renderer/svg";

export interface AvatarProps extends RenderAvatarOptions { avatar: AvatarDefinition }
export function BotAvatar({ avatar, ...options }: AvatarProps) {
  const svg = renderAvatar(avatar, options);
  return <span className={options.className} dangerouslySetInnerHTML={{ __html: svg }} aria-label={options.title ?? "Generated bot avatar"} />;
}
