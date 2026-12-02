import { Component, computed, inject } from '@angular/core';
import { FocusOnInit } from '../../focus-on-init';
import { errorText, noticeText } from '../../reason-text';
import { VitalsService } from '../../vitals.service';
import { StoryService } from './story';

const ACTION = 'Start breathing';

@Component({
  selector: 'app-chat',
  imports: [FocusOnInit],
  templateUrl: './chat.html',
  host: { '(document:keydown.enter)': 'onEnter($event)' },
})
export class Chat {
  protected readonly vitals = inject(VitalsService);
  protected readonly story = inject(StoryService);
  protected readonly problem = computed(
    () =>
      errorText(this.vitals.error(), this.vitals.errorMidSession(), ACTION) ??
      (noticeText(this.vitals.notice(), ACTION) || null),
  );

  protected readonly lastMessageId = computed(() => `msg-${String(this.story.messages().length - 1)}`);

  protected onEnter(event: Event): void {
    if (event.target instanceof HTMLButtonElement) return;
    this.story.advance();
  }
}
