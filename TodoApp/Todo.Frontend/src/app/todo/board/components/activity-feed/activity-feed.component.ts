import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { CollabActivity, CollaborationService } from '../../service/collaboration.service';

interface TimedActivity extends CollabActivity { fading: boolean; }

const DISPLAY_MS = 4000;  // notification stays this long
const FADE_MS    = 500;   // matches CSS transition duration

@Component({
  selector: 'app-activity-feed',
  templateUrl: './activity-feed.component.html',
  styleUrls: ['./activity-feed.component.scss'],
})
export class ActivityFeedComponent implements OnInit, OnDestroy {

  displayed:     TimedActivity[] = [];
  onlineCount    = 1;
  isPartyMode    = false;
  justActivated  = false;   // true for 1.8 s when 1→2 users (pulse)

  private subs   = new Subscription();
  private timers: ReturnType<typeof setTimeout>[] = [];
  private prevCount = 1;

  constructor(
    public collab: CollaborationService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.subs.add(this.collab.activities$.subscribe(list => {
      if (!list.length) return;
      const newest = list[0];
      if (this.displayed.some(d => d.id === newest.id)) return;

      const item: TimedActivity = { ...newest, fading: false };
      this.displayed = [item, ...this.displayed].slice(0, 4);
      this.cdr.detectChanges();

      // Start fade-out after DISPLAY_MS, then remove after FADE_MS
      const ft = setTimeout(() => {
        item.fading = true;
        this.cdr.detectChanges();
        const rt = setTimeout(() => {
          this.displayed = this.displayed.filter(d => d.id !== item.id);
          this.cdr.detectChanges();
        }, FADE_MS);
        this.timers.push(rt);
      }, DISPLAY_MS);
      this.timers.push(ft);
    }));

    this.subs.add(this.collab.onlineCount$.subscribe(c => {
      if (this.prevCount === 1 && c > 1) {
        // Just entered party mode — animate badge
        this.justActivated = true;
        const t = setTimeout(() => { this.justActivated = false; this.cdr.detectChanges(); }, 1800);
        this.timers.push(t);
      }
      this.prevCount   = c;
      this.onlineCount = c;
      this.isPartyMode = c > 1;
      this.cdr.detectChanges();
    }));
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    this.timers.forEach(clearTimeout);
  }

  trackId(_: number, a: TimedActivity): string { return a.id; }
}
