import { Component, computed, inject } from '@angular/core';
import { StoryService } from '../screens/chat/story';
import { VitalsService } from '../vitals.service';

@Component({
  selector: 'app-shell',
  templateUrl: './shell.html',
})
export class Shell {
  protected readonly vitals = inject(VitalsService);
  private readonly story = inject(StoryService);
  // The simulated module never opens the camera, so the indicator never claims it is on.
  protected readonly cameraOn = computed(() => !this.vitals.simulated && this.vitals.cameraOn());

  protected exit(): void {
    if (this.vitals.story) {
      const screen = this.vitals.screen();
      if (screen === 'summary') this.story.finish(this.vitals.summary());
      else if (screen === 'chat') this.story.reset();
    }
    this.vitals.exit();
  }
}
