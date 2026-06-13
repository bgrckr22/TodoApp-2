import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { Subject, Subscription, forkJoin, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, switchMap } from 'rxjs/operators';
import { ProjectService, Project, ProjectVisibility } from '../board/service/project.service';
import { UserFollowService, UserFollowSummary } from './service/user-follow.service';

const AVATAR_PALETTE = ['#6366f1', '#06b6d4', '#ec4899', '#10b981', '#f59e0b', '#a855f7'];
const TRENDING_TAG_LIMIT = 8;

export type FeedSortBy = 'date' | 'name';

@Component({
  selector: 'app-feed',
  templateUrl: './feed.component.html',
  styleUrls: ['./feed.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FeedComponent implements OnInit, OnDestroy {

  readonly ProjectVisibility = ProjectVisibility;

  searchTerm = '';
  searchResults: UserFollowSummary[] = [];
  searchProjects: Project[] = [];
  suggestions: UserFollowSummary[] = [];
  feed: Project[] = [];

  trendingTags: { tag: string; count: number }[] = [];
  activeTag: string | null = null;
  sortBy: FeedSortBy = 'date';

  searching = false;
  loadingFeed = true;
  loadingPeople = true;
  loadingMore = false;
  feedHasMore = false;
  searchHasMore = false;

  private readonly pageSize = 20;
  private feedPage = 1;
  private searchPage = 1;

  private searchTerms = new Subject<string>();
  private subs = new Subscription();

  constructor(
    private followService: UserFollowService,
    private projectService: ProjectService,
    private router: Router,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.loadFeed();
    this.loadSuggestions();

    this.subs.add(
      this.searchTerms.pipe(
        debounceTime(300),
        distinctUntilChanged(),
        switchMap(term => {
          const trimmed = term.trim();
          if (trimmed.length < 2) return of(null);

          this.searching = true;
          this.searchPage = 1;
          return forkJoin({
            users: this.followService.searchUsers(trimmed).pipe(
              catchError(() => of({ data: [] as UserFollowSummary[] })),
            ),
            projects: this.projectService.search(trimmed, 1, this.pageSize, this.activeTag ?? undefined).pipe(
              catchError(() => of({ data: { items: [] as Project[], hasMore: false, totalCount: 0 } })),
            ),
          });
        }),
      ).subscribe(res => {
        if (res !== null) {
          this.searchResults = res.users?.data ?? res.users ?? [];
          const projectsResult = res.projects?.data ?? res.projects ?? { items: [], hasMore: false };
          this.searchProjects = projectsResult.items ?? [];
          this.searchHasMore = projectsResult.hasMore ?? false;
        }
        this.searching = false;
        this.cdr.markForCheck();
      })
    );
  }

  ngOnDestroy(): void { this.subs.unsubscribe(); }

  // ── Search ───────────────────────────────────────────────────────────────

  onSearchInput(value: string): void {
    this.searchTerm = value;
    if (value.trim().length < 2) this.searchResults = [];
    this.searchTerms.next(value);
    this.cdr.markForCheck();
  }

  clearSearch(): void {
    this.searchTerm = '';
    this.searchResults = [];
    this.searchProjects = [];
    this.searching = false;
    this.cdr.markForCheck();
  }

  get isSearching(): boolean {
    return this.searchTerm.trim().length >= 2;
  }

  /** The side panel shows live search matches while typing, suggestions otherwise — both refresh "kişi bazında". */
  get sidePeople(): UserFollowSummary[] {
    return this.isSearching ? this.searchResults : this.suggestions;
  }

  /** Main column shows matching projects (by name/description/tag) while searching, the personalized feed otherwise. Filtering by tag is done backend-side. */
  get mainProjects(): Project[] {
    const base = this.isSearching ? this.searchProjects : this.feed;
    return this.sortProjects(base);
  }

  get mainLoading(): boolean {
    return this.isSearching ? this.searching : this.loadingFeed;
  }

  /** Whether a "load more" page exists for the currently visible list. */
  get mainHasMore(): boolean {
    return this.isSearching ? this.searchHasMore : this.feedHasMore;
  }

  // ── Data loading ─────────────────────────────────────────────────────────

  private loadFeed(): void {
    this.loadingFeed = true;
    this.feedPage = 1;
    const tag = this.activeTag ?? undefined;
    this.subs.add(
      this.followService.getFeed(1, this.pageSize, tag)
        .pipe(catchError(() => of({ data: { items: [] as Project[], hasMore: false, totalCount: 0 } })))
        .subscribe(res => {
          const result = res?.data ?? res ?? { items: [], hasMore: false, totalCount: 0 };
          this.feed = result.items ?? [];
          this.feedHasMore = result.hasMore ?? false;
          // Trending tags are computed from the unfiltered feed only, so the chip list
          // doesn't collapse to a single entry once a tag filter is applied.
          if (!tag) this.trendingTags = this.computeTrendingTags(this.feed);
          this.loadingFeed = false;
          this.cdr.markForCheck();
        })
    );
  }

  /** Fetches the next page for whichever list (feed or search results) is currently visible. */
  loadMore(): void {
    if (this.loadingMore || !this.mainHasMore) return;
    this.loadingMore = true;
    const tag = this.activeTag ?? undefined;

    if (this.isSearching) {
      const nextPage = this.searchPage + 1;
      this.subs.add(
        this.projectService.search(this.searchTerm.trim(), nextPage, this.pageSize, tag)
          .pipe(catchError(() => of({ data: { items: [] as Project[], hasMore: false, totalCount: 0 } })))
          .subscribe(res => {
            const result = res?.data ?? res ?? { items: [], hasMore: false, totalCount: 0 };
            this.searchProjects = [...this.searchProjects, ...(result.items ?? [])];
            this.searchHasMore = result.hasMore ?? false;
            this.searchPage = nextPage;
            this.loadingMore = false;
            this.cdr.markForCheck();
          })
      );
    } else {
      const nextPage = this.feedPage + 1;
      this.subs.add(
        this.followService.getFeed(nextPage, this.pageSize, tag)
          .pipe(catchError(() => of({ data: { items: [] as Project[], hasMore: false, totalCount: 0 } })))
          .subscribe(res => {
            const result = res?.data ?? res ?? { items: [], hasMore: false, totalCount: 0 };
            this.feed = [...this.feed, ...(result.items ?? [])];
            this.feedHasMore = result.hasMore ?? false;
            this.feedPage = nextPage;
            this.loadingMore = false;
            this.cdr.markForCheck();
          })
      );
    }
  }

  private loadSuggestions(): void {
    this.loadingPeople = true;
    this.subs.add(
      this.followService.getSuggestions().pipe(catchError(() => of({ data: [] as UserFollowSummary[] }))).subscribe(res => {
        this.suggestions = res?.data ?? res ?? [];
        this.loadingPeople = false;
        this.cdr.markForCheck();
      })
    );
  }

  // ── Follow / unfollow ────────────────────────────────────────────────────

  toggleFollow(user: UserFollowSummary, event: MouseEvent): void {
    event.stopPropagation();
    this.subs.add(
      this.followService.toggleFollow(user, [this.searchResults, this.suggestions]).subscribe({
        next: () => { this.loadFeed(); this.cdr.markForCheck(); },
        error: () => this.cdr.markForCheck(),
      })
    );
  }

  // ── Star / unstar ────────────────────────────────────────────────────────

  toggleStarProject(project: Project, event: MouseEvent): void {
    event.stopPropagation();
    this.subs.add(
      this.projectService.toggleStar(project, [this.feed, this.searchProjects]).subscribe({
        next: () => this.cdr.markForCheck(),
        error: () => this.cdr.markForCheck(),
      })
    );
  }

  // ── Navigation ───────────────────────────────────────────────────────────

  openProject(project: Project): void {
    const board = project.boards?.[0];
    if (!board) return;
    // Hand the full project over so the topbar can show correct info / "guest viewer"
    // role for it even though it isn't part of this user's own Project/GetList result.
    this.projectService.setExternalProject(project);
    this.projectService.selectBoard(board.id, board.name);
    this.router.navigate(['/board']);
  }

  // ── Trending tags & sort/filter ──────────────────────────────────────────

  /** Aggregates the tags carried by the current feed and ranks them by how often they appear. */
  private computeTrendingTags(projects: Project[]): { tag: string; count: number }[] {
    const counts = new Map<string, number>();
    for (const project of projects) {
      for (const rawTag of project.tags ?? []) {
        const tag = rawTag.trim().toLowerCase();
        if (!tag) continue;
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, TRENDING_TAG_LIMIT)
      .map(([tag, count]) => ({ tag, count }));
  }

  /** Clicking a trending tag filters the feed by it instead of triggering a text search; clicking it again clears the filter. */
  toggleTagFilter(tag: string): void {
    this.activeTag = this.activeTag === tag ? null : tag;
    this.refreshForTagChange();
  }

  clearTagFilter(): void {
    if (this.activeTag === null) return;
    this.activeTag = null;
    this.refreshForTagChange();
  }

  /** Re-runs the currently visible list (feed or search results) from page 1 with the new tag filter applied backend-side. */
  private refreshForTagChange(): void {
    if (this.isSearching) {
      this.searching = true;
      this.searchPage = 1;
      this.subs.add(
        this.projectService.search(this.searchTerm.trim(), 1, this.pageSize, this.activeTag ?? undefined)
          .pipe(catchError(() => of({ data: { items: [] as Project[], hasMore: false, totalCount: 0 } })))
          .subscribe(res => {
            const result = res?.data ?? res ?? { items: [], hasMore: false, totalCount: 0 };
            this.searchProjects = result.items ?? [];
            this.searchHasMore = result.hasMore ?? false;
            this.searching = false;
            this.cdr.markForCheck();
          })
      );
    } else {
      this.loadFeed();
    }
    this.cdr.markForCheck();
  }

  setSortBy(value: FeedSortBy): void {
    if (this.sortBy === value) return;
    this.sortBy = value;
    this.cdr.markForCheck();
  }

  private sortProjects(projects: Project[]): Project[] {
    const sorted = [...projects];
    if (this.sortBy === 'name') {
      sorted.sort((a, b) => a.name.localeCompare(b.name, 'tr', { sensitivity: 'base' }));
    } else {
      sorted.sort((a, b) => new Date(b.createdDate ?? 0).getTime() - new Date(a.createdDate ?? 0).getTime());
    }
    return sorted;
  }

  // ── Display helpers ──────────────────────────────────────────────────────

  initial(name?: string): string {
    return (name ?? '?').trim().charAt(0).toUpperCase() || '?';
  }

  avatarColor(id: string): string {
    let hash = 0;
    for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
    return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
  }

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

  trackUser(_i: number, u: UserFollowSummary): string { return u.userId; }

  navigateToProfile(userName: string, event: MouseEvent): void {
    event.stopPropagation();
    if (!userName) return;
    this.router.navigate(['/u', userName]);
  }
  trackProject(_i: number, p: Project): string { return p.id; }
}
