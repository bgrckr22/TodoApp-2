import { Injectable } from '@angular/core';
import { DecodeService } from '../../service/decode.service';

@Injectable({ providedIn: 'root' })
export class OnboardingService {

  private readonly DISMISS_PREFIX = 'onboarding-tour-dismissed-';
  private readonly STEPS_PREFIX = 'onboarding-tour-steps-';

  constructor(private decode: DecodeService) {}

  /** True if the current user is logged in and hasn't permanently skipped the tour. */
  isTourActive(): boolean {
    const userId = this.decode.getUserId();
    if (!userId) return false;
    return localStorage.getItem(this.DISMISS_PREFIX + userId) !== '1';
  }

  /** Permanently dismiss the whole tour ("Atla"). */
  dismissTour(): void {
    const userId = this.decode.getUserId();
    if (!userId) return;
    localStorage.setItem(this.DISMISS_PREFIX + userId, '1');
  }

  isStepDone(stepId: string): boolean {
    return this.getDoneSteps().includes(stepId);
  }

  markStepDone(stepId: string): void {
    const userId = this.decode.getUserId();
    if (!userId) return;
    const done = this.getDoneSteps();
    if (!done.includes(stepId)) {
      done.push(stepId);
      localStorage.setItem(this.STEPS_PREFIX + userId, JSON.stringify(done));
    }
  }

  private getDoneSteps(): string[] {
    const userId = this.decode.getUserId();
    if (!userId) return [];
    try {
      return JSON.parse(localStorage.getItem(this.STEPS_PREFIX + userId) || '[]');
    } catch {
      return [];
    }
  }
}
