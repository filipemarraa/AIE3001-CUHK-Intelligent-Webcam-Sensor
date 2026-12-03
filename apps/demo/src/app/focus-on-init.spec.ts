import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { FocusOnInit } from './focus-on-init';

@Component({
  imports: [FocusOnInit],
  template: `
    <h1 appFocusOnInit>Title</h1>
    <button type="button" appFocusOnInit>{{ label }}</button>
  `,
})
class Host {
  readonly label = 'Go';
}

describe('FocusOnInit', () => {
  it('makes a heading focusable by script and leaves a button in the Tab order', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('h1')?.getAttribute('tabindex')).toBe('-1');
    expect(el.querySelector('button')?.hasAttribute('tabindex')).toBe(false);
  });
});
