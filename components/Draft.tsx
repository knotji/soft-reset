"use client";

import { createContext, useContext, useRef, useState, type ReactNode } from "react";

function useFields() {
  const [mood, setMood] = useState(0);
  const [text, setText] = useState("");
  // A story already flagged by the reader must still lead to support after a trip to /about.
  const grave = useRef("");
  return { mood, setMood, text, setText, grave };
}

const Draft = createContext<ReturnType<typeof useFields> | null>(null);

// Only the shared layout outlives a visit to /about. No story goes into history or storage.
export function DraftProvider({ children }: { children: ReactNode }) {
  return <Draft.Provider value={useFields()}>{children}</Draft.Provider>;
}

export function useDraft() {
  const draft = useContext(Draft);
  if (!draft) throw new Error("Missing draft provider");
  return draft;
}
