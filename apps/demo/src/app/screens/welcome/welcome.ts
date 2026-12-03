import { Component, computed, inject, input } from '@angular/core';
import { FocusOnInit } from '../../focus-on-init';
import { errorText, noticeText } from '../../reason-text';
import { VitalsService } from '../../vitals.service';

const ACTION = 'Turn on camera';

@Component({
  selector: 'app-welcome',
  imports: [FocusOnInit],
  templateUrl: './welcome.html',
})
export class Welcome {
  protected readonly vitals = inject(VitalsService);
  readonly video = input.required<HTMLVideoElement>();
  protected readonly errorText = computed(() => errorText(this.vitals.error(), this.vitals.errorMidSession(), ACTION));

  protected readonly statusText = computed(() => {
    if (this.vitals.starting()) {
      return this.vitals.simulated ? 'Starting the simulation…' : 'Starting the camera and the face tracker…';
    }
    return noticeText(this.vitals.notice(), ACTION);
  });

  protected turnOnCamera(): void {
    void this.vitals.consentAndStart(this.video());
  }
}
