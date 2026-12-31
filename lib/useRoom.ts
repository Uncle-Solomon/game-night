"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ClientMessage, HostView, PlayView, ServerMessage, TvView, View } from "@/shared/types";
import { GAME_SERVER } from "./server";

export type Status = "connecting" | "open" | "reconnecting" | "missing" | "kicked" | "closed" | "badkey";
export type JoinInfo = Extract<ServerMessage, { t: "needJoin" }>;
export type Shout = { key: number; s: number; name: string; avatar: number };

interface Options {
  /** The first message, sent after every (re)connection. */
  hello: () => ClientMessage;
  onWelcome?: (token: string) => void;
  onShout?: (s: Shout) => void;
}

/** Keeps one connection to a game room alive, and hands back the latest view of it. */
export function useRoom<V extends View>(pin: string, options: Options) {
  const [view, setView] = useState<V | null>(null);
  const [status, setStatus] = useState<Status>("connecting");
  const [join, setJoin] = useState<JoinInfo | null>(null);
  const [error, setError] = useState<{ code: string; message: string; at: number } | null>(null);
  const ws = useRef<WebSocket | null>(null);
  const offset = useRef<number | null>(null);
  const opts = useRef(options);
  opts.current = options;

  const send = useCallback((m: ClientMessage) => {
    if (ws.current?.readyState !== WebSocket.OPEN) return false;
    ws.current.send(JSON.stringify(m));
    return true;
  }, []);

  useEffect(() => {
    let stopped = false;
    let tries = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let shoutKey = 0;
    let lastHeard = Date.now();

    // Messages are stamped by the server. The one that travelled fastest gives the best estimate.
    const learnTime = (now: number) => {
      const o = now - Date.now();
      offset.current = offset.current == null ? o : Math.max(o, offset.current - 5);
    };

    const connect = () => {
      if (stopped) return;
      clearTimeout(retry);
      const socket = new WebSocket(`${GAME_SERVER.replace(/^http/, "ws")}/ws/${pin}`);
      ws.current = socket;
      socket.onopen = () => {
        tries = 0;
        lastHeard = Date.now();
        socket.send(JSON.stringify(opts.current.hello()));
      };
      socket.onmessage = (e) => {
        if (socket !== ws.current) return;
        lastHeard = Date.now();
        if (e.data === "pong") return;
        const m = JSON.parse(e.data) as ServerMessage;
        switch (m.t) {
          case "view":
            learnTime(m.v.now);
            setStatus("open");
            setJoin(null);
            setView(m.v as V);
            break;
          case "count":
            learnTime(m.now);
            setView((v) => (v ? { ...v, answered: m.answered, expected: m.expected } : v));
            break;
          case "players":
            learnTime(m.now);
            setView((v) => (v && "players" in v ? { ...v, players: m.players, playerCount: m.playerCount } : v));
            break;
          case "needJoin":
            setStatus("open");
            setView(null);
            setJoin(m);
            break;
          case "welcome":
            opts.current.onWelcome?.(m.token);
            break;
          case "shout":
            opts.current.onShout?.({ key: ++shoutKey, s: m.s, name: m.name, avatar: m.avatar });
            break;
          case "kicked":
            stopped = true;
            setStatus("kicked");
            break;
          case "closed":
            stopped = true;
            setStatus("closed");
            break;
          case "error":
            if (m.code === "missing" || m.code === "key") {
              stopped = true;
              setStatus(m.code === "key" ? "badkey" : "missing");
            } else setError({ code: m.code, message: m.message, at: Date.now() });
        }
      };
      socket.onclose = () => {
        if (stopped || socket !== ws.current) return;
        setStatus("reconnecting");
        retry = setTimeout(connect, Math.min(400 * 1.7 ** tries++, 5000) * (0.7 + Math.random() * 0.6));
      };
    };

    const wakeUp = () => {
      if (document.visibilityState === "hidden") return;
      const state = ws.current?.readyState;
      if (state === WebSocket.CLOSED || state === WebSocket.CLOSING || Date.now() - lastHeard > 25_000) {
        tries = 0;
        ws.current?.close();
        connect();
      }
    };
    // Phones drop connections silently, so check that the line is alive.
    const beat = setInterval(() => {
      if (ws.current?.readyState === WebSocket.OPEN) {
        if (Date.now() - lastHeard > 25_000) ws.current.close();
        else ws.current.send("ping");
      }
    }, 8000);
    document.addEventListener("visibilitychange", wakeUp);
    window.addEventListener("online", wakeUp);
    window.addEventListener("pageshow", wakeUp);
    connect();
    return () => {
      stopped = true;
      clearInterval(beat);
      clearTimeout(retry);
      document.removeEventListener("visibilitychange", wakeUp);
      window.removeEventListener("online", wakeUp);
      window.removeEventListener("pageshow", wakeUp);
      const socket = ws.current;
      ws.current = null;
      socket?.close();
    };
  }, [pin]);

  const serverNow = useCallback(() => Date.now() + (offset.current ?? 0), []);
  return { view, status, join, error, send, serverNow };
}

export type Room<V extends View = TvView | HostView | PlayView> = ReturnType<typeof useRoom<V>>;

/** Re-renders a few times a second while a clock is on screen. */
export function useClock(room: { serverNow: () => number }, running: boolean, every = 100): number {
  const [now, setNow] = useState(() => room.serverNow());
  const { serverNow } = room;
  useEffect(() => {
    setNow(serverNow());
    if (!running) return;
    const t = setInterval(() => setNow(serverNow()), every);
    return () => clearInterval(t);
  }, [running, every, serverNow]);
  return now;
}

/** Milliseconds left on the current screen, whether or not it is paused. */
export const msLeft = (v: { deadline: number | null; remaining: number | null; paused: boolean }, now: number): number | null =>
  v.paused ? v.remaining : v.deadline == null ? null : Math.max(v.deadline - now, 0);
