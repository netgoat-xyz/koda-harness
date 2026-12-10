"use client";

import { useEffect } from "react";
import { initLandingMotion } from "./motion";

export function LandingMotion() {
  useEffect(() => initLandingMotion(), []);
  return null;
}
