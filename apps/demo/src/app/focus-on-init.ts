import { Directive, ElementRef, afterNextRender, booleanAttribute, inject, input } from '@angular/core';

// Each screen replaces the previous one, which takes the focused button with it; the focus would fall back to the
// page body. Moving it to the new screen's heading tells a screen-reader user where they are.
@Directive({
  selector: '[appFocusOnInit]',
  host: { tabindex: '-1' },
})
export class FocusOnInit {
  readonly appFocusOnInit = input(true, { transform: booleanAttribute });
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterNextRender(() => {
      if (this.appFocusOnInit()) this.el.nativeElement.focus({ preventScroll: true });
    });
  }
}
