import { Component, computed, inject } from '@angular/core';
import { FocusOnInit } from '../../focus-on-init';
import { instructionText } from '../../reason-text';
import { VitalsService } from '../../vitals.service';

@Component({
  selector: 'app-calibration',
  imports: [FocusOnInit],
  templateUrl: './calibration.html',
})
export class Calibration {
  private readonly vitals = inject(VitalsService);
  protected readonly text = computed(() => instructionText(this.vitals.estimate()));
}
