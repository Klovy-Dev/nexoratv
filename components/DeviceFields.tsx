"use client";

import { useEffect, useState } from "react";

/**
 * Champs cachés `device_id` et `device_fp` pour l'anti-abus de l'essai
 * gratuit (lib/trial-guard.ts) :
 *  - device_id : identifiant aléatoire gardé dans le navigateur
 *    (localStorage + cookie, 2 ans) ;
 *  - device_fp : empreinte SHA-256 de caractéristiques stables du navigateur
 *    (rendu canvas / WebGL, écran, fuseau, langues, matériel), qui reste la
 *    même si l'identifiant est effacé.
 */
const KEY = "nx_did";

function readCookie(name: string): string {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : "";
}

function deviceId(): string {
  let id = "";
  try {
    id = localStorage.getItem(KEY) ?? "";
  } catch {}
  if (!/^[a-f0-9-]{16,80}$/i.test(id)) id = readCookie(KEY);
  if (!/^[a-f0-9-]{16,80}$/i.test(id)) {
    id = crypto.randomUUID?.() ??
      Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  try {
    localStorage.setItem(KEY, id);
  } catch {}
  document.cookie = `${KEY}=${id}; path=/; max-age=${60 * 60 * 24 * 730}; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
  return id;
}

function canvasSignature(): string {
  try {
    const c = document.createElement("canvas");
    c.width = 240;
    c.height = 60;
    const g = c.getContext("2d");
    if (!g) return "";
    g.textBaseline = "top";
    g.font = "16px 'Arial'";
    g.fillStyle = "#f60";
    g.fillRect(100, 1, 62, 20);
    g.fillStyle = "#069";
    g.fillText("NexoraTV ✓ 24h, essai 😃", 2, 15);
    g.fillStyle = "rgba(102, 204, 0, 0.7)";
    g.fillText("NexoraTV ✓ 24h, essai 😃", 4, 17);
    g.beginPath();
    g.arc(50, 30, 20, 0, Math.PI * 2);
    g.stroke();
    return c.toDataURL();
  } catch {
    return "";
  }
}

function webglSignature(): string {
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl") ?? c.getContext("experimental-webgl")) as WebGLRenderingContext | null;
    if (!gl) return "";
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return [
      ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      gl.getParameter(gl.MAX_TEXTURE_SIZE),
      gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
      (gl.getSupportedExtensions() ?? []).length,
    ].join("|");
  } catch {
    return "";
  }
}

async function fingerprint(): Promise<string> {
  const n = navigator as Navigator & { deviceMemory?: number };
  const parts = [
    n.platform,
    n.hardwareConcurrency,
    n.deviceMemory ?? "",
    n.maxTouchPoints,
    (n.languages ?? [n.language]).join(","),
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    `${screen.width}x${screen.height}x${screen.colorDepth}@${devicePixelRatio}`,
    canvasSignature(),
    webglSignature(),
  ].join("~");
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export default function DeviceFields() {
  const [id, setId] = useState("");
  const [fp, setFp] = useState("");

  useEffect(() => {
    setId(deviceId());
    fingerprint().then(setFp, () => setFp(""));
  }, []);

  return (
    <>
      <input type="hidden" name="device_id" value={id} />
      <input type="hidden" name="device_fp" value={fp} />
    </>
  );
}
