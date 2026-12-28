// Input mode (docs/specs/m2-phone-layout.md, Decision 6): touch, or keyboard and mouse. Separate from
// the layout mode, and set by the last input: a touch press sets touch; a key press without a
// modifier, or a pointer move whose pointerType is "mouse", sets keys. Legacy mouse events never
// switch it, because a tap fires them too and would flip a phone back after every tap. Pure.

export type InputMode = "keys" | "touch";

/** The facts of an input event the mode reads (DOM's own InputEvent is a different thing). */
export type InputSignal =
  | { readonly type: "pointerdown"; readonly pointerType: string }
  | { readonly type: "pointermove"; readonly pointerType: string }
  | { readonly type: "keydown"; readonly key: string; readonly ctrlKey: boolean; readonly metaKey: boolean; readonly altKey: boolean };

/** Keys that are only modifiers: pressing one alone is not a key press that brings the hints back. */
const MODIFIER_KEYS: ReadonlySet<string> = new Set(["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock", "Fn", "OS"]);

/** The mode before any input: touch where the main pointer is a finger (`(pointer: coarse)`), so a phone's first screen shows no key hints. */
export function firstInputMode(coarse: boolean): InputMode {
  return coarse ? "touch" : "keys";
}

/** The input mode after an event. */
export function nextInputMode(current: InputMode, e: InputSignal): InputMode {
  if (e.type === "pointerdown") return e.pointerType === "touch" ? "touch" : current;
  if (e.type === "pointermove") return e.pointerType === "mouse" ? "keys" : current;
  if (e.ctrlKey || e.metaKey || e.altKey || MODIFIER_KEYS.has(e.key)) return current;
  return "keys";
}

/**
 * Whether a hover path may run (Decision 6, PH14): only for a mouse, and never in touch mode.
 * `pointerType` is the event's own for a pointer event; for a legacy mouse event (mouseenter,
 * mousemove), which carries none, it is the last pointer seen in a pointerdown or pointermove
 * (`App.lastPointer`), so the compatibility mouse events after a touch or pen tap hover nothing.
 * Undefined (no pointer seen yet, or a test's bare event) counts as a mouse.
 */
export function hoverAllowed(mode: InputMode | undefined, pointerType: string | undefined): boolean {
  return mode !== "touch" && (pointerType === undefined || pointerType === "mouse");
}
