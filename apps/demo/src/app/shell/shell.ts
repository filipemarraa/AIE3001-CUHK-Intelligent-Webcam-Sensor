import { Component, computed, inject } from '@angular/core';
import { VitalsService } from '../vitals.service';

@Component({
  selector: 'app-shell',
  templateUrl: './shell.html',
})
export class Shell {
  protected readonly vitals = inject(VitalsService);
  // The simulated module never opens the camera, so the indicator never claims it is on.
  protected readonly cameraOn = computed(() => !this.vitals.simulated && this.vitals.cameraOn());
}
