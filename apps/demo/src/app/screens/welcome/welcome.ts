import { Component, computed, inject, input } from '@angular/core';
import { FocusOnInit } from '../../focus-on-init';
import type { VitalsErrorCode } from 'vitals-web';
import { VitalsService } from '../../vitals.service';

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

@Component({
  selector: 'app-welcome',
  imports: [FocusOnInit],
  templateUrl: './welcome.html',
})
export class Welcome {
  protected readonly vitals = inject(VitalsService);
  readonly video = input.required<HTMLVideoElement>();
  protected readonly errorText = computed(() => {
    const error = this.vitals.error();
    if (error === null) return null;
    const engineFailure = error.code === 'vision_failed' || error.code === 'wasm_failed';
    return this.vitals.errorMidSession() && engineFailure ? STOPPED_TEXT : ERROR_TEXT[error.code];
  });

  protected readonly statusText = computed(() => {
    if (this.vitals.starting()) {
      return this.vitals.simulated ? 'Starting the simulation…' : 'Starting the camera and the face tracker…';
    }
    return this.vitals.notice() === 'no_signal' ? NO_SIGNAL_TEXT : '';
  });

  protected turnOnCamera(): void {
    void this.vitals.consentAndStart(this.video());
  }
}
