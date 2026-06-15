import { Directive, ElementRef, Input, OnChanges, OnDestroy, OnInit } from '@angular/core';
import { CoachTourService } from './coach-tour.service';

/** Marks an element as the target for a coach-mark tour step. Usage: [appCoachTarget]="'step-id'" */
@Directive({
  selector: '[appCoachTarget]',
  standalone: true,
})
export class CoachTargetDirective implements OnInit, OnChanges, OnDestroy {
  @Input('appCoachTarget') stepId!: string;

  constructor(private el: ElementRef<HTMLElement>, private tour: CoachTourService) {}

  ngOnInit(): void {
    this.tour.registerTarget(this.stepId, this.el.nativeElement);
  }

  ngOnChanges(): void {
    this.tour.registerTarget(this.stepId, this.el.nativeElement);
  }

  ngOnDestroy(): void {
    this.tour.unregisterTarget(this.stepId, this.el.nativeElement);
  }
}
