import { Component, HostListener, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { CoachActiveStep, CoachTourService } from './coach-tour.service';

@Component({
  selector: 'app-coach-mark',
  templateUrl: './coach-mark.component.html',
  styleUrls: ['./coach-mark.component.scss'],
})
export class CoachMarkComponent implements OnInit, OnDestroy {

  active: CoachActiveStep | null = null;
  spotlightStyle: Record<string, string> = {};
  ringStyle: Record<string, string> = {};
  cardStyle: Record<string, string> = {};

  private sub = new Subscription();
  private pollHandle: any;

  constructor(private tour: CoachTourService) {}

  ngOnInit(): void {
    this.sub.add(this.tour.active$.subscribe(active => {
      this.active = active;
      this.update();
    }));
    // Catches cases that don't fire a registration/route event,
    // e.g. a Column node appearing on the canvas.
    this.pollHandle = setInterval(() => {
      this.tour.recompute();
      this.update();
    }, 500);
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
    clearInterval(this.pollHandle);
  }

  @HostListener('window:resize')
  onResize(): void {
    this.update();
  }

  get stepNumber(): number {
    if (!this.active) return 0;
    return this.tour.steps.findIndex(s => s.id === this.active!.step.id) + 1;
  }

  get totalSteps(): number {
    return this.tour.steps.length;
  }

  get isLastStep(): boolean {
    return this.stepNumber === this.totalSteps;
  }

  next(): void {
    this.tour.next();
  }

  skip(): void {
    this.tour.skip();
  }

  private update(): void {
    const active = this.active;
    if (!active) return;

    const r = active.getRect();
    if (!r || (r.width === 0 && r.height === 0)) {
      this.active = null;
      return;
    }

    const pad = 10;
    const spotX = r.left - pad;
    const spotY = r.top - pad;
    const spotW = r.width + pad * 2;
    const spotH = r.height + pad * 2;

    this.spotlightStyle = {
      left: `${spotX}px`,
      top: `${spotY}px`,
      width: `${spotW}px`,
      height: `${spotH}px`,
    };

    const ringPad = 14;
    this.ringStyle = {
      left: `${spotX - ringPad}px`,
      top: `${spotY - ringPad}px`,
      width: `${spotW + ringPad * 2}px`,
      height: `${spotH + ringPad * 2}px`,
    };

    const cardWidth = 320;
    const margin = 20;
    let left = spotX;
    let top = spotY;

    switch (active.step.placement) {
      case 'right':
        left = spotX + spotW + ringPad + margin;
        top = spotY;
        break;
      case 'left':
        left = spotX - ringPad - margin - cardWidth;
        top = spotY;
        break;
      case 'bottom':
        left = spotX;
        top = spotY + spotH + ringPad + margin;
        break;
      case 'top':
        left = spotX;
        top = spotY - ringPad - margin - 170;
        break;
    }

    left = Math.min(Math.max(left, margin), window.innerWidth - cardWidth - margin);
    top = Math.min(Math.max(top, margin), window.innerHeight - margin - 60);

    this.cardStyle = {
      left: `${left}px`,
      top: `${top}px`,
      width: `${cardWidth}px`,
    };
  }
}
