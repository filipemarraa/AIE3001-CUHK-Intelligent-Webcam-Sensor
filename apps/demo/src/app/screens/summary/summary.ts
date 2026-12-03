import { Component, computed, inject } from '@angular/core';
import { FocusOnInit } from '../../focus-on-init';
import { breathingRateText, heartRateText } from '../../format';
import { VitalsService } from '../../vitals.service';
import { StoryService } from '../chat/story';

// The same cut-offs as the engine's confidence levels (engine/quality: high 0.75, medium 0.6).
export function qualityWord(q: number): 'good' | 'fair' | 'poor' {
  if (q >= 0.75) return 'good';
  if (q >= 0.6) return 'fair';
  return 'poor';
}

@Component({
  selector: 'app-summary',
  imports: [FocusOnInit],
  templateUrl: './summary.html',
})
export class Summary {
  protected readonly vitals = inject(VitalsService);
  private readonly story = inject(StoryService);
  protected readonly quality = computed(() => {
    const q = this.vitals.summary()?.qualityMean;
    return q === null || q === undefined ? '—' : `${qualityWord(q)} (${String(Math.round(q * 100))}%)`;
  });

  // Nothing to show at all: the visitor gets a reason and a tip instead of a list of dashes.
  protected readonly empty = computed(() => {
    const s = this.vitals.summary();
    return s !== null && s.hrStart === null && s.hrEnd === null && s.rrMean === null;
  });

  protected readonly heartRateStart = computed(() => heartRateText(this.vitals.summary()?.hrStart));
  protected readonly heartRateEnd = computed(() => heartRateText(this.vitals.summary()?.hrEnd));
  protected readonly breathingMean = computed(() => breathingRateText(this.vitals.summary()?.rrMean));

  protected showResults(): void {
    this.vitals.showNumbers.set(true);
  }

  protected backToChat(): void {
    this.story.finish(this.vitals.summary());
    this.vitals.startAgain();
  }
}
