import { Component, computed, inject } from '@angular/core';
import { Chat } from './screens/chat/chat';
import { Calibration } from './screens/calibration/calibration';
import { Exercise } from './screens/exercise/exercise';
import { Summary } from './screens/summary/summary';
import { Welcome } from './screens/welcome/welcome';
import { Shell } from './shell/shell';
import { TransparencyPanel } from './shell/transparency-panel';
import { VitalsService } from './vitals.service';

@Component({
  selector: 'app-root',
  imports: [Shell, Chat, Welcome, Calibration, Exercise, Summary, TransparencyPanel],
  templateUrl: './app.html',
  host: { '[class.story]': 'vitals.story' },
})
export class App {
  protected readonly vitals = inject(VitalsService);
  protected readonly fullWidth = computed(() => this.vitals.screen() === 'summary' || this.vitals.screen() === 'chat');
}
