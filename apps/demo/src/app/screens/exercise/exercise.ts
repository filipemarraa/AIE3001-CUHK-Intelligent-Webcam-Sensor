import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import type { BreathPhase, Confidence, Estimate } from 'vitals-web';
import { FocusOnInit } from '../../focus-on-init';
import { breathingRateText, heartRateText } from '../../format';
import { instructionText } from '../../reason-text';
import { EXERCISE_S, type HeartRateReading, TARGET_RPM, VitalsService } from '../../vitals.service';

const INHALE_SHARE = 0.4;
const TICK_MS = 250;
export const HOLD_S = 30;

export function guideLabel(elapsedS: number, periodS: number): 'Breathe in' | 'Breathe out' {
  return elapsedS % periodS < periodS * INHALE_SHARE ? 'Breathe in' : 'Breathe out';
}

const PHASE_TEXT: Record<BreathPhase, string> = {
  in: 'breathing in',
  out: 'breathing out',
  hold: 'holding',
};

export function timeLeftText(elapsedS: number, totalS: number): string {
  const left = Math.max(0, Math.ceil(totalS - elapsedS));
  return `${String(Math.floor(left / 60))}:${String(left % 60).padStart(2, '0')}`;
}

export function readingStatus(confidence: Confidence | undefined): { text: string; weak: boolean } | null {
  if (confidence === 'high' || confidence === 'medium') return { text: 'Reading is stable', weak: false };
  if (confidence === 'low') return { text: 'Reading is uncertain', weak: true };
  return null;
}

// The last shown heart rate stays on screen with its age, so a lost reading does not look like a stalled system.
export function heldHeartRate(
  last: HeartRateReading | null,
  current: Estimate | null,
): { value: string; ageS: number } | null {
  if (last === null || current === null) return null;
  if (current.confidence !== 'invalid' && current.hrBpm !== null) return null;
  const ageMs = current.tMs - last.tMs;
  return ageMs > HOLD_S * 1000 ? null : { value: heartRateText(last.bpm), ageS: Math.round(ageMs / 1000) };
}

@Component({
  selector: 'app-exercise',
  imports: [FocusOnInit],
  templateUrl: './exercise.html',
})
export class Exercise {
  protected readonly vitals = inject(VitalsService);
  protected readonly periodS = 60 / TARGET_RPM;
  protected readonly exerciseS = EXERCISE_S;
  // The service starts the exercise timer when this screen appears, so both count from the same moment.
  protected readonly elapsedS = signal(0);
  protected readonly timeLeft = computed(() => timeLeftText(this.elapsedS(), EXERCISE_S));

  protected readonly label = computed(() => guideLabel(this.elapsedS(), this.periodS));
  protected readonly estimate = this.vitals.estimate;
  protected readonly invalid = computed(() => this.estimate()?.confidence === 'invalid');
  protected readonly reason = computed(() => instructionText(this.estimate()));
  protected readonly status = computed(() => readingStatus(this.estimate()?.confidence));
  protected readonly phase = computed(() => {
    const p = this.estimate()?.breathPhase;
    return p === null || p === undefined ? null : PHASE_TEXT[p];
  });

  constructor() {
    const startedAt = Date.now();
    const timer = setInterval(() => {
      this.elapsedS.set((Date.now() - startedAt) / 1000);
    }, TICK_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
    });
  }

  protected readonly heartRate = computed(() => heartRateText(this.estimate()?.hrBpm));
  protected readonly held = computed(() => heldHeartRate(this.vitals.lastHeartRate(), this.estimate()));
  protected readonly breathingRate = computed(() => breathingRateText(this.estimate()?.rrRpm));

  protected toggleNumbers(): void {
    this.vitals.showNumbers.update((v) => !v);
  }
}
