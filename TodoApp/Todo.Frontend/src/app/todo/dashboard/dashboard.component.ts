import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  HostListener,
  OnDestroy,
  OnInit,
} from '@angular/core';
import { Router } from '@angular/router';
import { Subscription, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { ProjectService, Project, BoardListItem, ProjectVisibility } from '../board/service/project.service';
import { BoardService } from '../board/service/board.service';
import { NodeService } from '../node/service/node.service';
import { HyperspaceService } from '../shared/hyperspace.service';
import { LayoutService } from '../layout/service/app.layout.service';
import { ProjectMemberService } from '../member/service/project-member.service';
import { InvitationStatus, ProjectMember, ProjectRole } from '../member/model/project-member.model';
import { DecodeService } from '../service/decode.service';

// ── Role → visual config (mirrors the viewer/editor distinction in the UI) ───
const ROLE_META: Record<ProjectRole, { label: string; color: string }> = {
  [ProjectRole.Owner]:  { label: 'owner',  color: '#facc15' },
  [ProjectRole.Editor]: { label: 'editor', color: '#3b82f6' },
  [ProjectRole.Viewer]: { label: 'viewer', color: '#a78bfa' },
};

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

// Fixed symbol positions inside the viewport (avoids UI chrome)
const POSITIONS = [
  { left: '10%', top: '18%' },
  { left: '70%', top: '12%' },
  { left: '40%', top: '52%' },
  { left: '85%', top: '42%' },
  { left: '18%', top: '64%' },
  { left: '58%', top: '70%' },
  { left: '88%', top: '66%' },
  { left: '48%', top: '28%' },
];

// Positions for the small per-board "uzay" tiles — one per node type (mirrors
// the big viewport showing every type), kept off the bottom name-caption band
const MINI_POSITIONS = [
  { left: '12%', top: '14%' },
  { left: '50%', top: '10%' },
  { left: '83%', top: '20%' },
  { left: '28%', top: '36%' },
  { left: '67%', top: '40%' },
  { left: '14%', top: '56%' },
  { left: '47%', top: '58%' },
  { left: '85%', top: '56%' },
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

  readonly ProjectVisibility = ProjectVisibility;

  cards: ProjectCard[] = [];
  selected: ProjectCard | null = null;
  members: ProjectMember[] = [];

  // True when `selected` was opened from the "Yıldızladıkların" tab — these belong to other
  // people, so the detail view hides owner-only actions (new board, settings, manage team).
  selectedIsForeign = false;

  // ── Center detail tabs: boards grid vs. project discussion ───────────────
  detailTab: 'boards' | 'discussion' = 'boards';

  // ── Left panel tabs: "your projects" vs. "starred by you" ────────────────
  projectListTab: 'mine' | 'starred' = 'mine';
  starredProjects: Project[] = [];
  loadingStarred = false;
  private starredLoaded = false;

  // ── Board tile kebab ("...") menu — mirrors the sidebar's board context-menu pattern
  openedTileMenuId: string | null = null;
  tileMenuAnchor: { top: number; left: number } | null = null;
  activeTileBoard: BoardListItem | null = null;
  activeTileProjectId: string | null = null;

  // ── Drag-and-drop reordering of the project lists ────────────────────────
  draggedIndex: number | null = null;
  dragOverIndex: number | null = null;

  // ── Member management modal (truncated team list → "view all" opens this)
  showMemberModal = false;
  memberModalTab: 'members' | 'sent' | 'invitations' = 'members';
  readonly MEMBER_PREVIEW_COUNT = 3;

  // Per-board symbol sets for the small "uzay" tiles — keyed by board id,
  // built from each board's own real node-type stats (not the project aggregate)
  boardSymbols = new Map<string, CardSymbol[]>();

  // Real per-board node totals, summed from the same stats call — BoardListItem.nodeCount
  // is never populated by the backend (always 0), so we derive the true count ourselves
  boardNodeTotals = new Map<string, number>();

  private subs = new Subscription();
  private lastLoadedMembersFor: string | null = null;

  private readonly ANIM_DURATIONS = ['9s', '11s', '8s', '13s', '10s', '7s', '12s', '9.5s'];
  private readonly ANIM_DELAYS    = ['0s', '-3s', '-1.5s', '-5s', '-2s', '-4s', '-0.5s', '-6s'];

  constructor(
    private projectService: ProjectService,
    private boardService: BoardService,
    private nodeService: NodeService,
    public memberService: ProjectMemberService,
    public layoutService: LayoutService,
    private router: Router,
    private hyperspace: HyperspaceService,
    private cdr: ChangeDetectorRef,
    private decodeService: DecodeService,
  ) {}

  @HostListener('document:click')
  closeTileMenu(): void {
    this.openedTileMenuId = null;
    this.tileMenuAnchor = null;
    this.activeTileBoard = null;
    this.activeTileProjectId = null;
  }

  ngOnInit(): void {
    this.subs.add(
      this.projectService.projects$.subscribe(projects => {
        const previouslySelectedId = this.selected?.project.id ?? null;

        this.cards = projects.map(p => ({
          project: p,
          primaryBoardId: p.boards?.[0]?.id ?? null,
          symbols: [],
          totalNodes: 0,
          loading: true,
        }));

        this.selected = (previouslySelectedId && this.cards.find(c => c.project.id === previouslySelectedId))
          || this.cards[0]
          || null;

        this.cdr.markForCheck();
        this.loadAllStats();
        this.loadBoardSymbols();
        this.loadMembersForSelection();
      })
    );

    this.subs.add(
      this.memberService.members$.subscribe(members => {
        this.members = members.filter(m => m.status === InvitationStatus.Accepted);
        this.cdr.markForCheck();
      })
    );

    // Sidebar may not have triggered loadProjects() yet (e.g. hard refresh directly on '/').
    if (!this.projectService.projects.length) {
      this.subs.add(this.projectService.loadProjects().subscribe());
    }
  }

  private loadMembersForSelection(): void {
    const projectId = this.selected?.project.id ?? null;
    if (!projectId || projectId === this.lastLoadedMembersFor) return;
    this.lastLoadedMembersFor = projectId;
    this.subs.add(this.memberService.loadMembers(projectId).subscribe());
  }

  ngOnDestroy(): void { this.subs.unsubscribe(); }

  private loadAllStats(): void {
    const requests = this.cards.map((card, ci) => {
      if (!card.primaryBoardId) return of({ ci, stats: [] as { type: number; count: number }[] });
      return this.nodeService.getStats(card.primaryBoardId).pipe(
        map((res: any) => ({ ci, stats: this.parseStats(res) })),
        catchError(() => of({ ci, stats: [] as { type: number; count: number }[] })),
      );
    });

    if (!requests.length) return;

    forkJoin(requests).subscribe(results => {
      results.forEach(({ ci, stats }) => {
        const card = this.cards[ci];
        if (!card) return;
        card.loading = false;
        card.totalNodes = stats.reduce((s: number, n: any) => s + n.count, 0);
        card.symbols = this.buildSymbols(stats, POSITIONS, 8);
      });
      this.cdr.markForCheck();
    });
  }

  // Loads each board's own real node-type stats so its mini "uzay" tile shows
  // symbols that actually reflect that board's content (not the project aggregate).
  private loadBoardSymbols(): void {
    const boards = this.cards.flatMap(c => c.project.boards ?? []);
    if (!boards.length) return;

    const requests = boards.map(board =>
      this.nodeService.getStats(board.id).pipe(
        map((res: any) => ({ boardId: board.id, stats: this.parseStats(res) })),
        catchError(() => of({ boardId: board.id, stats: [] as { type: number; count: number }[] })),
      )
    );

    forkJoin(requests).subscribe(results => {
      results.forEach(({ boardId, stats }) => {
        this.boardSymbols.set(boardId, this.buildSymbols(stats, MINI_POSITIONS, MINI_POSITIONS.length));
        this.boardNodeTotals.set(boardId, stats.reduce((sum, s) => sum + s.count, 0));
      });
      this.cdr.markForCheck();
    });
  }

  getBoardSymbols(boardId: string): CardSymbol[] {
    return this.boardSymbols.get(boardId) ?? [];
  }

  getBoardNodeTotal(boardId: string): number | undefined {
    return this.boardNodeTotals.get(boardId);
  }

  private parseStats(res: any): { type: number; count: number }[] {
    return (res?.data ?? res ?? []).map((s: any) => ({
      type:  s.type  ?? s.Type,
      count: s.count ?? s.Count,
    }));
  }

  private buildSymbols(
    stats: { type: number; count: number }[],
    positions: typeof POSITIONS,
    limit: number,
  ): CardSymbol[] {
    return stats
      .filter(s => NODE_META[s.type])
      .sort((a, b) => b.count - a.count)
      .slice(0, limit)
      .map((s, i) => ({
        icon:         NODE_META[s.type].icon,
        color:        NODE_META[s.type].color,
        label:        NODE_META[s.type].label,
        count:        s.count,
        pos:          positions[i % positions.length],
        animIndex:    i % 8,
        animDuration: this.ANIM_DURATIONS[i % 8],
        animDelay:    this.ANIM_DELAYS[i % 8],
      }));
  }

  // ── Project list tabs ────────────────────────────────────────────────────

  setProjectListTab(tab: 'mine' | 'starred'): void {
    if (this.projectListTab === tab) return;
    this.projectListTab = tab;
    if (tab === 'starred' && !this.starredLoaded) this.loadStarredProjects();
    this.cdr.markForCheck();
  }

  private loadStarredProjects(): void {
    this.loadingStarred = true;
    this.starredLoaded = true;
    this.subs.add(
      this.projectService.getStarred().pipe(catchError(() => of({ data: [] as Project[] }))).subscribe(res => {
        this.starredProjects = res?.data ?? res ?? [];
        this.loadingStarred = false;
        this.cdr.markForCheck();
      })
    );
  }

  /** Selecting a starred project shows it in the same center/right detail view as your own projects — just in read-only "guest" mode, since you don't own it. */
  selectStarredProject(project: Project, event: MouseEvent): void {
    event.stopPropagation();
    if (this.selectedIsForeign && this.selected?.project.id === project.id) return;

    const card: ProjectCard = {
      project,
      primaryBoardId: project.boards?.[0]?.id ?? null,
      symbols: [],
      totalNodes: 0,
      loading: true,
    };

    this.selected = card;
    this.detailTab = 'boards';
    this.selectedIsForeign = true;
    this.members = [];
    this.lastLoadedMembersFor = null;
    // Lets the topbar show correct project info / "guest viewer" role if a board is opened from here.
    this.projectService.setExternalProject(project);
    this.cdr.markForCheck();
    this.loadStatsForCard(card);
  }

  private loadStatsForCard(card: ProjectCard): void {
    const boards = card.project.boards ?? [];
    if (!boards.length) { card.loading = false; this.cdr.markForCheck(); return; }

    const requests = boards.map(board =>
      this.nodeService.getStats(board.id).pipe(
        map((res: any) => ({ boardId: board.id, stats: this.parseStats(res) })),
        catchError(() => of({ boardId: board.id, stats: [] as { type: number; count: number }[] })),
      )
    );

    this.subs.add(
      forkJoin(requests).subscribe(results => {
        let total = 0;
        results.forEach(({ boardId, stats }) => {
          this.boardSymbols.set(boardId, this.buildSymbols(stats, MINI_POSITIONS, MINI_POSITIONS.length));
          this.boardNodeTotals.set(boardId, stats.reduce((sum, s) => sum + s.count, 0));
          total += stats.reduce((sum, s) => sum + s.count, 0);
        });

        card.loading = false;
        card.totalNodes = total;
        const primary = results.find(r => r.boardId === card.primaryBoardId) ?? results[0];
        card.symbols = this.buildSymbols(primary?.stats ?? [], POSITIONS, 8);
        this.cdr.markForCheck();
      })
    );
  }

  unstarProject(project: Project, event: MouseEvent): void {
    event.stopPropagation();
    this.subs.add(
      this.projectService.unstar(project.id).subscribe(() => {
        this.starredProjects = this.starredProjects.filter(p => p.id !== project.id);
        this.cdr.markForCheck();
      })
    );
  }

  // ── Drag-and-drop reordering ─────────────────────────────────────────────

  onDragStart(event: DragEvent, index: number): void {
    this.draggedIndex = index;
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(index));
    }
  }

  onDragOver(event: DragEvent, index: number): void {
    event.preventDefault();
    if (this.draggedIndex === null || this.draggedIndex === index) return;
    if (this.dragOverIndex !== index) {
      this.dragOverIndex = index;
      this.cdr.markForCheck();
    }
  }

  onDragLeave(index: number): void {
    if (this.dragOverIndex === index) {
      this.dragOverIndex = null;
      this.cdr.markForCheck();
    }
  }

  onDrop(event: DragEvent, index: number): void {
    event.preventDefault();
    const from = this.draggedIndex;
    this.draggedIndex = null;
    this.dragOverIndex = null;
    if (from === null || from === index) { this.cdr.markForCheck(); return; }

    if (this.projectListTab === 'mine') {
      const [moved] = this.cards.splice(from, 1);
      this.cards.splice(index, 0, moved);
      this.persistProjectOrder();
    } else {
      const [moved] = this.starredProjects.splice(from, 1);
      this.starredProjects.splice(index, 0, moved);
      this.persistStarredOrder();
    }
    this.cdr.markForCheck();
  }

  onDragEnd(): void {
    this.draggedIndex = null;
    this.dragOverIndex = null;
    this.cdr.markForCheck();
  }

  private persistProjectOrder(): void {
    const ids = this.cards.map(c => c.project.id);
    this.subs.add(this.projectService.reorderProjects(ids).subscribe());
  }

  private persistStarredOrder(): void {
    const ids = this.starredProjects.map(p => p.id);
    this.subs.add(this.projectService.reorderStarred(ids).subscribe());
  }

  // ── Selection ────────────────────────────────────────────────────────────

  selectProject(card: ProjectCard): void {
    if (!this.selectedIsForeign && this.selected?.project.id === card.project.id) return;
    this.selected = card;
    this.detailTab = 'boards';
    this.selectedIsForeign = false;
    this.lastLoadedMembersFor = null;
    this.projectService.setExternalProject(null);
    this.cdr.markForCheck();
    this.loadMembersForSelection();
  }

  // ── Navigation ───────────────────────────────────────────────────────────

  newBoard(card: ProjectCard, event: MouseEvent): void {
    event.stopPropagation();
    this.layoutService.openCreateBoardModal(card.project.id);
  }

  goToFeed(event: MouseEvent): void {
    event.stopPropagation();
    const el   = event.currentTarget as HTMLElement;
    const rect = el.getBoundingClientRect();
    this.hyperspace.jump(
      { x: rect.left, y: rect.top, w: rect.width, h: rect.height, accent: '#8b5cf6' },
      () => this.router.navigate(['/feed']),
    );
  }

  openBoard(card: ProjectCard, board: BoardListItem | undefined, event: MouseEvent): void {
    const target = board ?? card.project.boards?.[0];
    if (!target) return;
    const el     = event.currentTarget as HTMLElement;
    const rect   = el.getBoundingClientRect();
    const accent = card.symbols[0]?.color ?? '#6366f1';
    this.hyperspace.jump(
      { x: rect.left, y: rect.top, w: rect.width, h: rect.height, accent },
      () => {
        this.projectService.selectBoard(target.id, target.name);
        this.router.navigate(['/board']);
      },
    );
  }

  // ── Board tile kebab menu ────────────────────────────────────────────────

  toggleTileMenu(board: BoardListItem, projectId: string, event: MouseEvent): void {
    event.stopPropagation();

    if (this.openedTileMenuId === board.id) {
      this.closeTileMenu();
      return;
    }

    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.tileMenuAnchor = { top: rect.bottom + 4, left: rect.right - 190 };
    this.openedTileMenuId = board.id;
    this.activeTileBoard = board;
    this.activeTileProjectId = projectId;
    this.cdr.markForCheck();
  }

  editTileBoard(): void {
    if (!this.activeTileBoard || !this.activeTileProjectId) return;
    this.layoutService.openEditBoardModal(this.activeTileBoard, this.activeTileProjectId);
    this.closeTileMenu();
  }

  deleteTileBoard(): void {
    if (!this.activeTileBoard) return;
    const boardId = this.activeTileBoard.id;
    this.boardService.deleteBoard(boardId).subscribe(() => {
      this.projectService.loadProjects().subscribe();
    });
    this.closeTileMenu();
  }

  // ── Member panel + management modal ──────────────────────────────────────

  get visibleMembers(): ProjectMember[] {
    return this.members.slice(0, this.MEMBER_PREVIEW_COUNT);
  }

  get hiddenMemberCount(): number {
    return Math.max(0, this.members.length - this.MEMBER_PREVIEW_COUNT);
  }

  openMembersModal(tab: 'members' | 'sent' | 'invitations' = 'members'): void {
    this.memberModalTab = tab;
    this.showMemberModal = true;
    this.cdr.markForCheck();
  }

  closeMembersModal(): void {
    this.showMemberModal = false;
    this.cdr.markForCheck();
  }

  // ── Display helpers ──────────────────────────────────────────────────────

  timeAgo(dateStr?: string): string {
    if (!dateStr) return '';
    const then = new Date(dateStr).getTime();
    if (isNaN(then)) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - then) / 1000));

    if (diffSec < 60)            return 'az önce';
    if (diffSec < 3600)          return `${Math.floor(diffSec / 60)} dakika önce`;
    if (diffSec < 86400)         return `${Math.floor(diffSec / 3600)} saat önce`;
    if (diffSec < 86400 * 30)    return `${Math.floor(diffSec / 86400)} gün önce`;
    if (diffSec < 86400 * 365)   return `${Math.floor(diffSec / (86400 * 30))} ay önce`;
    return `${Math.floor(diffSec / (86400 * 365))} yıl önce`;
  }

  initial(name?: string): string {
    return (name ?? '?').trim().charAt(0).toUpperCase() || '?';
  }

  roleLabel(role: ProjectRole): string {
    return ROLE_META[role]?.label ?? 'member';
  }

  roleColor(role: ProjectRole): string {
    return ROLE_META[role]?.color ?? '#94a3b8';
  }

  trackMember(_i: number, m: ProjectMember): string { return m.membershipId; }

  navigateToProfile(userName: string | undefined): void {
    if (!userName) return;
    this.router.navigate(['/u', userName]);
  }

  get ownerUserName(): string | null {
    return this.selected?.project.ownerUserName ?? null;
  }

  get isSelectedOwner(): boolean {
    const myId = this.decodeService.getUserId();
    return !!myId && this.selected?.project.ownerId === myId;
  }

  trackCard(_i: number, c: ProjectCard): string { return c.project.id; }
  trackStarred(_i: number, p: Project): string { return p.id; }
  trackBoard(_i: number, b: BoardListItem): string { return b.id; }
}
