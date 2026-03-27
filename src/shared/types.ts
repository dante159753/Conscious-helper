export type SessionMode = "has_plans" | "no_plans";
export type EndReason = "user_quit" | "forced" | "game_exited";
export type BodyState = "good" | "tired" | "very_tired";
export type ReminderType = "body_check" | "time_commitment" | "force_warning";
export type ReminderResponse =
  | "good"
  | "tired"
  | "very_tired"
  | "go_do_things"
  | "wait_5min"
  | "stop_now"
  | "ignored";

export interface GameConfig {
  id: number;
  gameName: string;
  processName: string;
  exePath: string | null;
}

export interface GameSession {
  id: number;
  gameName: string;
  startTime: number;
  endTime: number | null;
  mode: SessionMode;
  committedTime: number | null;
  endReason: EndReason | null;
}

export interface ReminderRecord {
  id: number;
  sessionId: number;
  timestamp: number;
  type: ReminderType;
  userResponse: ReminderResponse | null;
  responseTimeMs: number | null;
}

export interface AppConfig {
  bodyCheckBaseInterval: number;
  bodyCheckTiredInterval: number;
  bodyCheckVeryTiredInterval: number;
  consecutiveVeryTiredThreshold: number;
  consecutiveIgnoreThreshold: number;
  absoluteTimeLimit: number;
  commitmentOverdueInterval: number;
  commitmentForceAfter: number;
  forceCountdown: number;
  soundEffect: string;
  autoStart: boolean;
}

export interface SchedulerState {
  sessionId: number;
  mode: SessionMode;
  committedTime: number | null;
  startTime: number;
  currentBodyInterval: number;
  consecutiveVeryTired: number;
  consecutiveIgnored: number;
  commitmentOverdueCount: number;
}

export interface OverlayParams {
  type: ReminderType;
  sessionStartTime: number;
  committedTime: number | null;
  soundEffect: string;
}

export interface StartDialogResult {
  mode: SessionMode;
  committedTime: number | null;
}

// IPC channel names
export const IPC = {
  OVERLAY_RESPONSE: "overlay:response",
  OVERLAY_PARAMS: "overlay:params",
  START_DIALOG_RESULT: "start-dialog:result",
  START_DIALOG_CANCEL: "start-dialog:cancel",
  GET_GAMES: "config:get-games",
  ADD_GAME: "config:add-game",
  REMOVE_GAME: "config:remove-game",
  GET_CONFIG: "config:get",
  SET_CONFIG: "config:set",
  GET_SESSIONS: "data:get-sessions",
  GET_REMINDERS: "data:get-reminders",
  GET_STATS: "data:get-stats",
  GET_RUNNING_PROCESSES: "process:get-running",
  PARSE_LNK: "lnk:parse",
  PARSE_EXE: "exe:parse",
} as const;
