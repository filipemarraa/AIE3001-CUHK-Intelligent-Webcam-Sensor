import type { Estimate, Reason, VitalsError, VitalsErrorCode } from 'vitals-web';
import type { Notice } from './vitals.service';

const REASON_TEXT: Record<Reason, string> = {
  no_face: 'Move into the frame',
  too_much_motion: 'Hold still',
  low_light: 'More light, please',
  talking: 'Try not to talk',
  warming_up: 'Getting a steady signal…',
  weak_pulse: 'Hold still and keep your face in the light',
};

export function reasonText(reason: Reason | null): string {
  return reason === null ? '' : REASON_TEXT[reason];
}

export function instructionText(estimate: Estimate | null): string {
  if (estimate === null) return '';
  if (estimate.reason === null && estimate.confidence === 'invalid') return REASON_TEXT.warming_up;
  return reasonText(estimate.reason);
}

const ERROR_TEXT: Record<VitalsErrorCode, string> = {
  camera_denied:
    "The camera permission was refused. Allow the camera for this page in the browser's address bar, then try again.",
  camera_unavailable: 'The camera is not available or was disconnected.',
  wasm_failed: 'The measuring engine failed to load. Reload the page to try again.',
  vision_failed: 'The face tracker failed to load. Reload the page to try again.',
  unsupported_browser: 'This browser is not supported. Use a recent Chrome on a laptop.',
};

// Each session starts a fresh worker, so a failure during a session needs a new start, not a reload.
const STOPPED_TEXT = 'The measurement stopped unexpectedly. Press “Turn on camera” to try again.';

const NO_SIGNAL_TEXT =
  'We could not get a steady signal. More light in front of your face usually helps; then press “Turn on camera”.';

export function errorText(error: VitalsError | null, midSession: boolean): string | null {
  if (error === null) return null;
  const engineFailure = error.code === 'vision_failed' || error.code === 'wasm_failed';
  return midSession && engineFailure ? STOPPED_TEXT : ERROR_TEXT[error.code];
}

export function noticeText(notice: Notice | null): string {
  return notice === 'no_signal' ? NO_SIGNAL_TEXT : '';
}
