import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit,
} from '@angular/core';
import { Router } from '@angular/router';
import { Subscription, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { ProjectService, Project } from '../board/service/project.service';
import { NodeService } from '../node/service/node.service';
import { HyperspaceService } from '../shared/hyperspace.service';

// ── Node type → visual config ────────────────────────────────────────────────
const NODE_META: Record<number, { icon: string; color: string; label: string }> = {
  0: { icon: 'pi-file-edit',    color: '#818cf8', label: 'Document' },
  1: { icon: 'pi-table',        color: '#34d399', label: 'Column' },
  2: { icon: 'pi-file',         color: '#facc15', label: 'Note' },
  3: { icon: 'pi-check-square', color: '#60a5fa', label: 'Todo' },
  4: { icon: 'pi-image',        color: '#fb923c', label: 'Image' },
  6: { icon: 'pi-pencil',       color: '#f472b6', label: 'Drawing' },
  7: { icon: 'pi-link',         color: '#a78bfa', label: 'Link' },
  8: { icon: 'pi-paperclip',    color: '#94a3b8', label: 'File' },
};

// Fixed symbol positions inside the card (avoids bottom info area)
const POSITIONS = [
  { left: '12%', top: '16%' },
  { left: '63%', top: '11%' },
  { left: '38%', top: '48%' },
  { left: '80%', top: '38%' },
  { left: '16%', top: '60%' },
  { left: '54%', top: '65%' },
  { left: '82%', top: '60%' },
  { left: '44%', top: '26%' },
];

export interface CardSymbol {
  icon: string;
  color: string;
  label: string;
  count: number;
  pos: typeof POSITIONS[number];
  animIndex: number;
  animDuration: string;
  animDelay: string;
}

export interface ProjectCard {
  project: Project;
  primaryBoardId: string | null;
  symbols: CardSymbol[];
  totalNodes: number;
  loading: boolean;
}

@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardComponent implements OnInit, OnDestroy {

  cards: ProjectCard[] = [];
  private subs = new Subscription();

  private readonly ANIM_DURATIONS = ['9s', '11s', '8s', '13s', '10s', '7s', '12s', '9.5s'];
  private readonly ANIM_DELAYS    = ['0s', '-3s', '-1.5s', '-5s', '-2s', '-4s', '-0.5s', '-6s'];

  constructor(
    private projectService: ProjectService,
    private nodeService: NodeService,
    private router: Router,
    private hyperspace: HyperspaceService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.subs.add(
      this.projectService.projects$.subscribe(projects => {
        this.cards = projects.map(p => ({
          project: p,
          primaryBoardId: p.boards?.[0]?.id ?? null,
          symbols: [],
          totalNodes: 0,
          loading: true,
        }));
        this.cdr.markForCheck();
        this.loadAllStats();
      })
    );

    // Sidebar is hidden on dashboard so app.menu never calls loadProjects().
    // Call it here if the store is empty (e.g. hard refresh directly on '/').
    if (!this.projectService.projects.length) {
      this.subs.add(this.projectService.loadProjects().subscribe());
    }
  }

  ngOnDestroy(): void { this.subs.unsubscribe(); }

  private loadAllStats(): void {
    const requests = this.cards.map((card, ci) => {
      if (!card.primaryBoardId) return of({ ci, stats: [] });
      return this.nodeService.getStats(card.primaryBoardId).pipe(
        map((res: any) => {
          const raw: { type: number; count: number }[] =
            (res?.data ?? res ?? []).map((s: any) => ({
              type:  s.type  ?? s.Type,
              count: s.count ?? s.Count,
            }));
          return { ci, stats: raw };
        }),
        catchError(() => of({ ci, stats: [] })),
      );
    });

    if (!requests.length) return;

    forkJoin(requests).subscribe(results => {
      results.forEach(({ ci, stats }) => {
        const card = this.cards[ci];
        if (!card) return;
        card.loading = false;
        card.totalNodes = stats.reduce((s: number, n: any) => s + n.count, 0);
        card.symbols = this.buildSymbols(stats);
      });
      this.cdr.markForCheck();
    });
  }

  private buildSymbols(stats: { type: number; count: number }[]): CardSymbol[] {
    return stats
      .filter(s => NODE_META[s.type])
      .sort((a, b) => b.count - a.count)
      .slice(0, 8)
      .map((s, i) => ({
        icon:         NODE_META[s.type].icon,
        color:        NODE_META[s.type].color,
        label:        NODE_META[s.type].label,
        count:        s.count,
        pos:          POSITIONS[i % POSITIONS.length],
        animIndex:    i % 8,
        animDuration: this.ANIM_DURATIONS[i % 8],
        animDelay:    this.ANIM_DELAYS[i % 8],
      }));
  }

  openBoard(card: ProjectCard, event: MouseEvent): void {
    const board = card.project.boards?.[0];
    if (!board) return;
    const el     = event.currentTarget as HTMLElement;
    const rect   = el.getBoundingClientRect();
    const accent = card.symbols[0]?.color ?? '#6366f1';
    this.hyperspace.jump(
      { x: rect.left, y: rect.top, w: rect.width, h: rect.height, accent },
      () => {
        this.projectService.selectBoard(board.id, board.name);
        this.router.navigate(['/board']);
      },
    );
  }

  trackCard(_i: number, c: ProjectCard): string { return c.project.id; }
}
