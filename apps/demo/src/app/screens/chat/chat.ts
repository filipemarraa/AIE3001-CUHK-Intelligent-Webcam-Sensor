import { Component, ElementRef, Injector, afterNextRender, computed, effect, inject, viewChild } from '@angular/core';
import { FocusOnInit } from '../../focus-on-init';
import { errorText, noticeText } from '../../reason-text';
import { VitalsService } from '../../vitals.service';
import { MAX_TYPED_CHARS, StoryService } from './story';

const ACTION = 'Start breathing';

@Component({
  selector: 'app-chat',
  imports: [FocusOnInit],
  templateUrl: './chat.html',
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

  protected readonly maxTypedChars = MAX_TYPED_CHARS;

  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  private readonly log = viewChild<ElementRef<HTMLElement>>('log');
  private readonly injector = inject(Injector);

  constructor() {
    this.story.checkMode();
    effect(() => {
      this.story.messages();
      this.story.typing();
      afterNextRender(
        () => {
          this.scrollToEnd();
        },
        { injector: this.injector },
      );
    });
  }

  private scrollToEnd(): void {
    const log = this.log()?.nativeElement;
    if (log === undefined) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    log.scrollTo({ top: log.scrollHeight, behavior: reduced ? 'auto' : 'smooth' });
  }

  protected typeOwn(): void {
    this.story.enableTyping();
    afterNextRender(
      () => {
        this.field()?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }

  protected start(): void {
    this.story.start();
    this.log()?.nativeElement.focus({ preventScroll: true });
  }
}
