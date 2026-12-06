/// <reference types="vite/client" />

interface Window {
  __AJOU_PREFETCH__?: {
    timetable?: Promise<unknown>;
    events?: Promise<unknown>;
  };
}
